import { LightningElement,track,wire } from 'lwc';
import Id from '@salesforce/user/Id';
import { getRecord } from 'lightning/uiRecordApi';
import UserNameFIELD from '@salesforce/schema/User.Name';
import sendMessage from '@salesforce/apex/ChatbotController.sendMessage';
import mp3 from '@salesforce/resourceUrl/messagesend';

export default class Chatbotui extends LightningElement {
    sound = mp3;
    userWelcomeMessage = `Hello!`; // Cuurent User welcome message
    userId = Id; // Current User Id
    @track pastedImages = []; // Array to hold pasted images
    
    //Media Recorder Variables
    isRecording = false;
    audioContext;
    analyser;
    microphone;
    dataArray;
    animationId;
    mediaStream;
    @track bars = Array.from({ length: 12 }, (_, i) => ({
        id: i,
        style: 'height:1px'
    }));


    //speech synthesis variables
    recognition;
    isrecognizing = false;

    //get user messages and bot messages
    @track messages = []; // Array to hold chat messages
    messageId = 0;
    
    //get current user info
    @wire(getRecord, { recordId: '$userId', fields: [UserNameFIELD]})
     currentUserInfo({error, data}) {
         if (data) {
            console.log(data);
             this.userWelcomeMessage = `Hello ${data.fields.Name.value}!`;
         } else if (error) {
             console.error(error);
         }
     }
  

    get redColor(){
        return this.isRecording ? 'red' : '';        
    }

    

    async startVoiceInput() {
        this.sound && new Audio(this.sound).play();
        if (this.isRecording) {
            this.stopRecording();
            return;
        }
        if (!this.recognition) {
        this.initSpeechRecognition();
    }
        try {
            
            this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });

            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            this.analyser = this.audioContext.createAnalyser();
            this.analyser.fftSize = 32;

            this.microphone = this.audioContext.createMediaStreamSource(this.mediaStream);
            this.microphone.connect(this.analyser);

            this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);

            this.isRecording = true;
            this.animateWaveform();
            this.recognition.start();   
            this.isRecognizing = true;
        } catch (e) {
            console.error('Mic permission error', e);
        }
    }

    animateWaveform() {
        this.analyser.getByteFrequencyData(this.dataArray);

        this.bars = this.bars.map((bar, i) => {
            const value = this.dataArray[i] || 0;
            const height = Math.max(6, value / 2);
            return {
                ...bar,
                style: `height:${height}px`
            };
        });

        this.animationId = requestAnimationFrame(() => this.animateWaveform());
    }

    stopRecording() {
        // Stop animation
    if (this.animationId) {
        cancelAnimationFrame(this.animationId);
        this.animationId = null;
    }
    // Stop speech recognition
    if (this.recognition && this.isRecognizing) {
        this.recognition.stop();
        this.isRecognizing = false;
    }
    // STOP MICROPHONE HARDWARE 🔥
    if (this.mediaStream) {
        this.mediaStream.getTracks().forEach(track => track.stop());
        this.mediaStream = null;
    }

    // Close AudioContext
    if (this.audioContext) {
        this.audioContext.close();
        this.audioContext = null;
    }

    this.isRecording = false;
    }

    initSpeechRecognition() {
    const SpeechRecognition =
        window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
        console.error('SpeechRecognition not supported');
        return;
    }

    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.lang = 'en-US';

    this.recognition.onresult = (event) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
        }

        // Update textarea live
        const textarea = this.template.querySelector('.chatgpt-textarea');
        if (textarea) {
            textarea.value = transcript;
        }
    };

    this.recognition.onerror = (e) => {
        console.error('Speech error', e);
        this.stopVoiceInput();
    };

    this.recognition.onend = () => {
        this.isRecognizing = false;
    };
}

    autoResize(event) {
    const textarea = event.target;

    textarea.style.height = 'auto';

    const maxHeight = 96; // px (must match CSS)
    textarea.style.height =
        Math.min(textarea.scrollHeight, maxHeight) + 'px';
}

  
handlePaste(event) {
    const items = event.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
        const item = items[i];

        // ✅ Detect image
        if (item.type.startsWith('image/')) {
            event.preventDefault(); // stop default paste

            const blob = item.getAsFile();
            const reader = new FileReader();

            reader.onload = () => {
                this.pastedImages = [
                    ...this.pastedImages,
                    {
                        id: Date.now(),
                        src: reader.result, // base64 preview
                        file: blob
                    }
                ];
            };

            reader.readAsDataURL(blob);
        }
    }
}

removeImage(event) {
    const id = event.target.dataset.id;
    this.pastedImages = this.pastedImages.filter(img => img.id !== Number(id));
}

handleKeyDown(event) {
    // ENTER (Submit)
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault(); // ❗ stop newline
        this.handleSubmit();
        return;
    }

    // SHIFT + ENTER (New line)
    if (event.key === 'Enter' && event.shiftKey) {
        // allow newline
        requestAnimationFrame(() => {
            this.autoResize({ target: event.target });
        });
    }
}


handleSubmit() {
    const textarea = this.template.querySelector('.chatgpt-textarea');
    if (!textarea || !textarea.value.trim()) return;

    const userText = textarea.value.trim();

    // 1️⃣ Add user message
    this.messages = [
        ...this.messages,
        {
            id: Date.now().toString(),
            role: 'user',
            text: userText,
            cssClass: 'message user'
        }
    ];

    // Reset input
    textarea.value = '';
    textarea.style.height = '22px';
    
    sendMessage({ userMessage: userText })
            .then(res => {
                console.log('AI Response:', res);
                const formattedText = this.formatAIResponse(res);
                this.addMessage(formattedText, 'assistant');
            })
            .catch(err => {
                this.addMessage(
                    err.body?.message || 'Something went wrong',
                    'assistant'
                );
            });



    // Scroll
    this.scrollToBottom();

    // 2️⃣ Call AI
   // this.getBotResponse(userText);
}

getBotResponse(userText) {
    // simulate AI response for now
    setTimeout(() => {
        this.messages = [
            ...this.messages,
            {
                id: (Date.now() + 1).toString(),
                role: 'assistant',
                text: `You said: "${userText}"`,
                cssClass: 'message assistant'
            }
        ];

        this.scrollToBottom();
    }, 600);
}

scrollToBottom() {
    requestAnimationFrame(() => {
        const body = this.template.querySelector('[data-id="chatBody"]');
        if (body) {
            body.scrollTop = body.scrollHeight;
        }
    });
}


addMessage(text, role) {
        this.messages.push({
            id: ++this.messageId,
            text,
            cssClass: role === 'user'
                ? 'message user'
                : 'message assistant'
        });

        setTimeout(() => this.scrollBottom(), 0);
    }

    formatAIResponse(res) {
    let output = res.message || '';

    if (res.data) {
        // Object info
        if (res.data.object) {
            output += `\n\n📦 Object: ${res.data.object}`;
        }

        // Record Id
        if (res.data.id) {
            output += `\n🆔 Record Id: ${res.data.id}`;
        }

        // Fields (generic loop)
        if (res.data.fields && typeof res.data.fields === 'object') {
            output += `\n\n📝 Fields:\n`;
            Object.keys(res.data.fields).forEach(key => {
                output += `• ${key}: ${res.data.fields[key]}\n`;
            });
        }

        // Future-proof: arrays / warnings / extra info
        Object.keys(res.data).forEach(key => {
            if (!['id', 'object', 'fields'].includes(key)) {
                output += `\nℹ️ ${key}: ${JSON.stringify(res.data[key])}`;
            }
        });
    }

    return output.trim();
}


    
}