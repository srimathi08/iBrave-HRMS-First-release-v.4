import { LightningElement, api } from 'lwc';
import COMPANY_LOGO from '@salesforce/resourceUrl/QbayLogo';
import jsPdfRes from '@salesforce/resourceUrl/jsPDF';
import domToImageRes from '@salesforce/resourceUrl/domToImage';
import { loadScript } from 'lightning/platformResourceLoader';
import saveResumePDF from '@salesforce/apex/ResumePDFController1.saveResumePDF';
import getRecordName from '@salesforce/apex/ResumePDFController1.getRecordName';
import BADGE_ADMIN from '@salesforce/resourceUrl/SFDC_Admin';
import BADGE_PD1 from '@salesforce/resourceUrl/SFDC_PD1';
import BADGE_APPBUILDER from '@salesforce/resourceUrl/SFDC_AppBuilder';

export default class ResumePreview extends LightningElement {
  @api OutputPrompt;
  @api BadgeList;
  @api recordId;
  @api download() { this.handleDownloadPDF(); }

  companyLogoUrl = COMPANY_LOGO; // used only for PDF
  badgeUrls = [];                // used only for PDF
  librariesInitialized = false;
  jsPDF;
  domtoimage;
  recordName;                   // fetched to name the file

  handleClick() {
    const child = this.template.querySelector('c-resume-preview');
    child?.download();
  }

  renderedCallback() {
    if (!this.librariesInitialized) {
      Promise.all([loadScript(this, jsPdfRes), loadScript(this, domToImageRes)])
        .then(() => {
          this.jsPDF = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
          this.domtoimage = window.domtoimage;
          this.librariesInitialized = true;
        })
        .catch(error => console.error('❌ Error loading libraries:', error));
    }

    // Render ONLY the prompt content in the component (no logo/badges in template)
    if (this.OutputPrompt) {
      const container = this.template.querySelector('.resume-content');
      if (container) {
        const cleanedHtml = this.OutputPrompt.replace(/<iframe[\s\S]*?<\/iframe>/gi, '');
        if (container.innerHTML !== cleanedHtml) container.innerHTML = cleanedHtml;
      }
    }

    if (this._buildBadges && this.badgeUrls.length === 0 && this.BadgeList) {
      this._buildBadges(this.BadgeList);
    }
  }

  connectedCallback() {
    // Map selected names to static resource URLs (for PDF use only)
    const byResName = {
      SFDC_Admin: BADGE_ADMIN,
      SFDC_PD1: BADGE_PD1,
      SFDC_AppBuilder: BADGE_APPBUILDER
    };
    const build = (list) => {
      if (!list) { this.badgeUrls = []; return; }
      const names = list.split(',').map(s => s.trim()).map(s => s.replace(/^&/, '')).filter(Boolean);
      this.badgeUrls = names.map(n => byResName[n]).filter(Boolean);
    };
    build(this.BadgeList);
    this._buildBadges = build;

    // Fetch record name to use as the file name
    if (this.recordId) {
      getRecordName({ recordId: this.recordId })
        .then(name => { this.recordName = name; })
        .catch(e => console.warn('⚠️ Could not fetch record name:', e));
    }
  }

  // ---- helpers: load images for PDF (not shown in component) ----
  async _loadUrlAsJpeg(url, quality = 0.75) {
    if (!url) return null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await new Promise(res => (img.onload = img.onerror = res));
    if (!img.width || !img.height) return null;

    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; // flatten transparency for smaller JPEG
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    return { dataUrl: c.toDataURL('image/jpeg', quality), ratio: img.height / img.width };
  }

  async _loadBadgesAsDataUrls() {
    if (!this.badgeUrls || this.badgeUrls.length === 0) return [];
    const out = [];
    for (const src of this.badgeUrls) {
      const j = await this._loadUrlAsJpeg(src, 0.75);
      if (j?.dataUrl) out.push(j); // [{dataUrl, ratio}]
    }
    return out;
  }

  // Collect natural page-break candidates (in captured image pixels)
  _collectBreaksPx(page, scale) {
    const pageRect = page.getBoundingClientRect();
    const toPx = (clientY) => Math.round((clientY - pageRect.top + page.scrollTop) * scale);
    const selectors = [
      '.resume-content p', '.resume-content li',
      '.resume-content h1', '.resume-content h2', '.resume-content h3',
      '.resume-content h4', '.resume-content h5', '.resume-content h6',
      '.resume-content .section', '.resume-content .block'
    ];
    const nodes = page.querySelectorAll(selectors.join(','));
    const breaks = [];
    nodes.forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.height > 4) breaks.push(toPx(r.bottom));
    });
    page.querySelectorAll('.resume-content br').forEach(br => {
      breaks.push(toPx(br.getBoundingClientRect().bottom));
    });
    breaks.push(Math.round(page.scrollHeight * scale));
    return [...new Set(breaks)].sort((a, b) => a - b);
  }

  get isDownloadDisabled() { return !this.librariesInitialized; }

  // sanitize a string for use as a filename
  _safeFileBase(name) {
    const fallback = 'Resume';
    if (!name || typeof name !== 'string') return fallback;
    return name.replace(/[\\/:*?"<>|]/g, '').trim() || fallback;
  }

  // ---- PDF build: logo & badges added ONLY to PDF ----
  async handleDownloadPDF() {
    if (!this.librariesInitialized || !this.jsPDF || !this.domtoimage) return;

    const MAX_MB = 5; // hard size limit
    const QUALITY_STEPS = [0.6, 0.5, 0.45, 0.4, 0.35];
    const SCALE_STEPS = [1.0, 0.9, 0.8];
    const MARGIN_MM = 5, GAP_MM = 3;
    const BADGE_W_MM = 10, GAP_B_MM = 2;

    // ↓↓↓ smaller logo (was 30)
    const LOGO_W_MM = 12;

    const b64Bytes = (b64) => Math.floor(b64.length * 0.75);
    const bytesToMB = (n) => (n / 1024 / 1024);

    // 1) Find the capture node (content only)
    const page =
      this.template.querySelector('#capture') ||
      this.template.querySelector('[data-id="capture"]');
    if (!page) { console.error('Capture element not found.'); return; }

    // Wait for content images
    const imgs = page.querySelectorAll('img');
    await Promise.all([...imgs].map(img =>
      img.complete ? Promise.resolve() : new Promise(res => (img.onload = img.onerror = res))
    ));

    // 2) Load logo & badges from static resources (no DOM logo/badges)
    const logo = await this._loadUrlAsJpeg(this.companyLogoUrl, 0.75); // {dataUrl, ratio}
    const footerBadgesJpeg = await this._loadBadgesAsDataUrls();       // [{dataUrl, ratio}]

    // 3) PDF builder
    const tryBuild = async (quality, scale) => {
      const widthPx  = Math.round(page.scrollWidth  * scale);
      const heightPx = Math.round(page.scrollHeight * scale);
      const breaksPx = this._collectBreaksPx(page, scale);

      const domJpeg = await this.domtoimage.toJpeg(page, {
        bgcolor: '#ffffff',
        quality: Math.min(0.9, Math.max(0.3, quality + 0.1)),
        useCORS: true,
        cacheBust: true,
        width: widthPx,
        height: heightPx,
        style: { transform: `scale(${scale})`, transformOrigin: 'top left', overflow: 'visible' }
      });

      const big = new Image(); big.crossOrigin = 'anonymous'; big.src = domJpeg;
      await new Promise(r => (big.onload = big.onerror = r));

      const pdf = new this.jsPDF('p', 'mm', 'a4');
      const pdfW = pdf.internal.pageSize.getWidth();
      const pdfH = pdf.internal.pageSize.getHeight();

      const contentW = pdfW - 2 * MARGIN_MM;
      const logoHmm  = logo ? LOGO_W_MM * (logo.ratio || 1) : 0;
      const HEADER_MM = logo ? (logoHmm + GAP_MM) : 0;

      const footerMaxHmm = footerBadgesJpeg.length
        ? Math.max(...footerBadgesJpeg.map(b => BADGE_W_MM * (b.ratio || 1)))
        : 0;
      const FOOTER_MM = footerMaxHmm ? (footerMaxHmm + 2) : 0;

      const usableHmm = Math.max((pdfH - 2 * MARGIN_MM) - HEADER_MM - FOOTER_MM, 10);
      const pxPerPageMax = Math.floor((usableHmm / contentW) * big.width);
      const TOL_MM = 6;
      const tolPx = Math.round(TOL_MM * (big.width / contentW));

      const sliceCanvas = document.createElement('canvas');
      let ySrc = 0, first = true;

      while (ySrc < big.height) {
        const hardMax = ySrc + pxPerPageMax;
        let end = null;
        for (let i = breaksPx.length - 1; i >= 0; i--) {
          const br = breaksPx[i];
          if (br <= hardMax && br - ySrc >= 40) { end = br; break; }
        }
        if (!end) end = hardMax;
        const gapPx = hardMax - end;
        if (gapPx > 0) {
          for (let i = 0; i < breaksPx.length; i++) {
            const br = breaksPx[i];
            if (br > end && br <= hardMax + tolPx && br - ySrc >= 40) { end = br; break; }
          }
        }

        const hPx = Math.min(end - ySrc, big.height - ySrc);
        sliceCanvas.width = big.width;
        sliceCanvas.height = hPx;
        const ctx = sliceCanvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(big, 0, ySrc, big.width, hPx, 0, 0, big.width, hPx);

        const sliceJpeg = sliceCanvas.toDataURL('image/jpeg', quality);

        if (!first) pdf.addPage(); first = false;

        const sliceHmm = hPx * (contentW / big.width);
        const yDestMm = MARGIN_MM + HEADER_MM;
        pdf.addImage(sliceJpeg, 'JPEG', MARGIN_MM, yDestMm, contentW, sliceHmm);

        // Header logo (PDF-only)
        if (logo?.dataUrl) {
          const x = pdfW - MARGIN_MM - LOGO_W_MM;
          const y = MARGIN_MM;
          pdf.addImage(logo.dataUrl, 'JPEG', x, y, LOGO_W_MM, logoHmm);
        }

        // Footer badges (PDF-only)
        if (footerBadgesJpeg.length) {
          let x = pdfW - MARGIN_MM - BADGE_W_MM;
          footerBadgesJpeg.forEach(b => {
            const h = BADGE_W_MM * (b.ratio || 1);
            const y = pdfH - MARGIN_MM - h;
            pdf.addImage(b.dataUrl, 'JPEG', x, y, BADGE_W_MM, h);
            x -= (BADGE_W_MM + GAP_B_MM);
          });
        }

        ySrc += hPx;
      }

      const dataUri = pdf.output('datauristring');
      const base64Data = dataUri.split(',')[1] || '';
      const sizeMB = bytesToMB(b64Bytes(base64Data));
      return { pdf, base64Data, sizeMB };
    };

    // Try combos until ≤ MAX_MB
    let result = null;
    outer:
    for (const s of SCALE_STEPS) {
      for (const q of QUALITY_STEPS) {
        result = await tryBuild(q, s);
        if (result.sizeMB <= MAX_MB) break outer;
      }
    }
    if (!result) { console.error('Failed to build PDF'); return; }

    // Build the filename from record name
    const fileBase = this._safeFileBase(this.recordName);
    const fileName = `${fileBase}.pdf`;

    // Save locally
    result.pdf.save(fileName);

    // Save to Files on related record
    try {
      if (result.base64Data && this.recordId) {
        await saveResumePDF({
          recordId: this.recordId,
          base64Data: result.base64Data,
          fileName
        });
        // eslint-disable-next-line no-console
        console.log(`✅ Uploaded as "${fileName}" to Files for record ${this.recordId}`);
      } else {
        // eslint-disable-next-line no-console
        console.warn('⚠️ Missing base64Data or recordId; skipping server save.');
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('❌ Failed to save PDF to Salesforce:', e);
    }
  }
}