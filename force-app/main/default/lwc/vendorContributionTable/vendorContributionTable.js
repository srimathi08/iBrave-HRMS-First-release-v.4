/*import { LightningElement, wire, track } from 'lwc';
import getData from '@salesforce/apex/VendorContributionController.getData';

export default class VendorContributionTable extends LightningElement {

    @track vendors = [];   // column headers
    @track rows = [];      // fully prepared rows
    @track error;

    @wire(getData)
    wiredData({ data, error }) {
        if (data) {
            this.prepareTable(data);
        } else if (error) {
            this.error = error;
            console.error(error);
        }
    }

    prepareTable(data) {
        let vendorSet = new Set();
        let tempMap = new Map();

        // Step 1: collect vendors & base rows
        data.forEach(rec => {
            vendorSet.add(rec.vendorName);

            let key = rec.clientName + '_' + rec.reqName;

            if (!tempMap.has(key)) {
                tempMap.set(key, {
                    key: key,
                    clientName: rec.clientName,
                    reqName: rec.reqName,
                    vendorCells: [] // 👈 array instead of map
                });
            }
        });

        this.vendors = Array.from(vendorSet).sort();

        // Step 2: fill vendor cells per row
        tempMap.forEach(row => {
            this.vendors.forEach(vendor => {
                let match = data.find(
                    d =>
                        d.clientName === row.clientName &&
                        d.reqName === row.reqName &&
                        d.vendorName === vendor
                );

                row.vendorCells.push({
                    vendor: vendor,
                    value: match ? match.count : 0
                });
            });
        });

        this.rows = Array.from(tempMap.values());
    }
}   */

   import { LightningElement, wire, track } from 'lwc';
import getData from '@salesforce/apex/VendorContributionController.getData';

export default class VendorContributionTable extends LightningElement {

    @track vendors = [];
    @track requirements = [];
    @track rows = [];

    @wire(getData)
    wiredData({ data }) {
        if (data) {
            this.prepareMatrix(data);
        }
    }

    prepareMatrix(data) {
        let vendorMap = new Map();
        let reqMap = new Map();
        let clientMap = new Map();

        // Collect vendors & requirements
        data.forEach(r => {
            if (!vendorMap.has(r.vendorName)) {
                vendorMap.set(r.vendorName, {
                    name: r.vendorName,
                    key: 'v_' + r.vendorName.replace(/\s/g, '_')
                });
            }

            if (!reqMap.has(r.reqName)) {
                reqMap.set(r.reqName, {
                    name: r.reqName,
                    key: 'r_' + r.reqName.replace(/\s/g, '_')
                });
            }

            if (!clientMap.has(r.clientName)) {
                clientMap.set(r.clientName, {
                    clientName: r.clientName,
                    key: 'c_' + r.clientName.replace(/\s/g, '_'),
                    cells: []   // 👈 flattened cells
                });
            }
        });

        this.vendors = Array.from(vendorMap.values());
        this.requirements = Array.from(reqMap.values());

        // Build rows with PRECOMPUTED cell keys
        this.rows = [];
        clientMap.forEach(client => {
            this.vendors.forEach(v => {
                this.requirements.forEach(r => {

                    let match = data.find(
                        d =>
                            d.clientName === client.clientName &&
                            d.vendorName === v.name &&
                            d.reqName === r.name
                    );

                    client.cells.push({
                        key: client.key + '_' + v.key + '_' + r.key, // ✅ PRECOMPUTED
                        value: match ? match.count : 0
                    });
                });
            });
            this.rows.push(client);
        });
    }
}