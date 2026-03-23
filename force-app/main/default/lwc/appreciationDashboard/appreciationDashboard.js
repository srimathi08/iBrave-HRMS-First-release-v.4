import { LightningElement } from 'lwc';
import { loadScript } from 'lightning/platformResourceLoader';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import d3 from '@salesforce/resourceUrl/d3';
import DATA from './data';
export default class AppreciationDashboard extends LightningElement {
svgWidth = 400;
svgHeight = 400;
d3Initialized = false;

    async renderedCallback() {
        if (this.d3Initialized) {
            return;
        }
        this.d3Initialized = true;

        try {
            await Promise.all([
                loadScript(this, d3 + '/d3.v7.min.js')
            ]);
            this.initializeD3();
        } catch (error) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Error loading D3',
                    message: error.message,
                    variant: 'error'
                })
            );
        }
    }


     initializeD3() {
        console.log('D3 version:');

        }
}