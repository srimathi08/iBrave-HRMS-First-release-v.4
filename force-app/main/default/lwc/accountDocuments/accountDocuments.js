import { LightningElement, api, track, wire } from 'lwc';
import getAccountFiles from '@salesforce/apex/AccountFileController.getAccountFiles';
import updateDocumentType from '@salesforce/apex/AccountFileController.updateDocumentType';
import { refreshApex } from '@salesforce/apex';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';

export default class AccountDocuments extends LightningElement {
    @api recordId;
    @track files = [];
    @track selectedDocType = '';
    wiredFiles;

    docTypeOptions = [
        { label: 'Photo', value: 'Photo' },
        { label: 'Driving License', value: 'Driving License' },
        { label: 'PAN', value: 'PAN' },
        { label: 'Aadhaar', value: 'Aadhaar' },
        { label: '10th Certificate', value: '10th' },
        { label: '12th Certificate', value: '12th' },
        { label: 'Degree', value: 'Degree' },
        { label: 'Post Graduation', value: 'Post Graduation' },
        { label: 'Last Salary Slip', value: 'Last Salary Slip' },
        { label: 'Experience/Relieving Letters', value: 'Experience/Relieving Letters' }
    ];

    columns = [
        { label: 'File Name', fieldName: 'Title', type: 'text' },
        { label: 'Document Type', fieldName: 'DocumentType', type: 'text' },
        { label: 'Uploaded By', fieldName: 'UploadedBy', type: 'text' },
        { label: 'Uploaded Date', fieldName: 'CreatedDate', type: 'date' },
        { type: 'button-icon', typeAttributes: {
            iconName: 'utility:preview',
            title: 'View File',
            name: 'view',
            variant: 'bare'
        }}
    ];

    @wire(getAccountFiles, { accountId: '$recordId' })
    wiredFilesMethod(result) {
        this.wiredFiles = result;
        if (result.data) {
            this.files = result.data;
        } else if (result.error) {
            console.error('Error fetching files', result.error);
        }
    }

    handleDocTypeChange(event) {
        this.selectedDocType = event.detail.value;
    }

    async handleUploadFinished(event) {
        const uploadedFiles = event.detail.files;
        if (!this.selectedDocType) {
            this.showToast('Error', 'Please select Document Type before uploading.', 'error');
            return;
        }
        const versionIds = uploadedFiles.map(f => f.contentVersionId);
        try {
            await updateDocumentType({ contentVersionIds: versionIds, documentType: this.selectedDocType });
            this.showToast('Success', 'File(s) uploaded successfully!', 'success');
            await refreshApex(this.wiredFiles);
            this.selectedDocType = '';
        } catch (error) {
            console.error(error);
            this.showToast('Error', 'Error updating document type.', 'error');
        }
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}