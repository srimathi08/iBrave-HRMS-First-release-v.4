import { LightningElement,track } from 'lwc';
import getPaginatedRecords from '@salesforce/apex/QueryLargeRecordsController.getAccountsBatch';
import refinePrompt from '@salesforce/apex/QbayPromptSearch.refinePrompt';
export default class QueryLargeRecords extends LightningElement {
    
    @track accounts = [];
    batchSize = 2000;
    isLoading = false;
    @track searchKey = '';
    @track htmlOutput = '';
    handleSearchChange(event){
        this.searchKey = event.target.value;
    }


    connectedCallback() {
        this.fetchAllBatches();
    }

    fetchAllBatches() {
        getPaginatedRecords()
            .then(result => {
                this.accounts = result;
                console.log('Total accounts fetched:', this.accounts.length);
            })
            .catch(error => {
                console.error('Error fetching accounts:', error);
            });
        }


    uploadFile() {
        if (!this.searchKey) {
            return;
        }
        this.showResults = true;
        this.isLoading = true;
        refinePrompt({ userInput: this.searchKey, rawData: JSON.stringify(this.accounts) })
            .then(finalResponse => {
                console.log('HTML Output from refinePrompt:', finalResponse);
                this.htmlOutput = finalResponse; // safe HTML assumed

 /* Inject raw HTML manually  (Added newly upto line33)
    // Wait for next tick to ensure the DOM is ready
    requestAnimationFrame(() => {
        const container = this.template.querySelector('.injected-html');
        if (container) {
            container.innerHTML = this.htmlOutput;
        }
    });*/
            })
            .catch(error => {
                console.error('Error fetching search results:', error);
            })
            .finally(() => {
                this.isLoading = false;
            });
    }
}