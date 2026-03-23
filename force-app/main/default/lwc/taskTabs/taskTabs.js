import { LightningElement, track } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';

import getTasks from '@salesforce/apex/TaskTabsController.getTasks';
import deleteTask from '@salesforce/apex/TaskTabsController.deleteTask';
import updateTask from '@salesforce/apex/TaskTabsController.updateTask';

export default class TaskTabs extends NavigationMixin(LightningElement) {

    // --------------------
    // State
    // --------------------
    @track activeTab = 'OPEN';
    @track rows = [];
    @track loaded = false;
    @track sortOrder = 'ASC';

    // --------------------
    // Tabs
    // --------------------
    tabs = [
        { label: 'Open', value: 'OPEN' },
        { label: 'Open – High', value: 'OPEN_HIGH' },
        { label: 'Open – Medium', value: 'OPEN_MEDIUM' },
        { label: 'Open – Normal', value: 'OPEN_NORMAL' },
        { label: 'Overdue', value: 'OVERDUE' }
    ];

    // --------------------
    // Priority picklist
    // --------------------
    priorityOptions = [
        { label: 'High', value: 'High' },
        { label: 'Medium', value: 'Medium' },
        { label: 'Normal', value: 'Normal' }
    ];

    // --------------------
    // Lifecycle
    // --------------------
    connectedCallback() {
        this.load();
    }

    // --------------------
    // UI helpers
    // --------------------
    get sortIcon() {
        return this.sortOrder === 'ASC'
            ? 'utility:arrowup'
            : 'utility:arrowdown';
    }

    get hasNoRecords() {
        return this.loaded && (!this.rows || this.rows.length === 0);
    }

    // --------------------
    // Events
    // --------------------
    handleTabChange(event) {
        this.activeTab = event.target.value;
        this.load();
    }

    toggleSort() {
        this.sortOrder = this.sortOrder === 'ASC' ? 'DESC' : 'ASC';
        this.load();
    }

    openNewTask() {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: {
                objectApiName: 'Task',
                actionName: 'new'
            }
        });
    }

    handleOpenRecord(event) {
        event.stopPropagation();
        const recordId = event.currentTarget.dataset.id;

        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: {
                recordId,
                objectApiName: 'Task',
                actionName: 'view'
            }
        });
    }

    // --------------------
    // Load tasks
    // --------------------
    async load() {
        this.loaded = false;

        try {
            const data = await getTasks({
                viewName: this.activeTab,
                sortOrder: this.sortOrder
            });

            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const todayStr = today.toISOString().slice(0, 10);

            const threeDaysFromNow = new Date(today);
            threeDaysFromNow.setDate(today.getDate() + 3);

            this.rows = data.map(t => {

                // ---- Due date color
                let dueClass = 'due-none';
                if (t.ActivityDate) {
                    const dueDate = new Date(t.ActivityDate);

                    if (dueDate < today && t.Status !== 'Completed') {
                        dueClass = 'due-overdue';
                    } else if (dueDate.toISOString().slice(0, 10) === todayStr) {
                        dueClass = 'due-today';
                    } else if (dueDate <= threeDaysFromNow) {
                        dueClass = 'due-soon';
                    } else {
                        dueClass = 'due-upcoming';
                    }
                }

                return {
                    ...t,

                    // Display helpers
                    ActivityDateDisplay: t.ActivityDate
                        ? new Date(t.ActivityDate).toDateString()
                        : '—',

                    priorityClass: `priority-${(t.Priority || 'normal').toLowerCase()}`,
                    dueClass,

                    Comments: t.Description || '—',
                    assignedTo: t.Owner?.Name || '—',

                    // Inline edit flags
                    isEditingSubject: false,
                    isEditingStatus: false,
                    isEditingPriority: false,
                    isEditingDescription: false,
                    isEditingActivityDate: false
                };
            });

            this.loaded = true;
        } catch (error) {
            console.error(error);
            this.loaded = true;
        }
    }

    // --------------------
    // Inline edit
    // --------------------
    startEdit(event) {
        const field = event.currentTarget.dataset.field;
        const id = event.currentTarget.dataset.id;

        this.rows = this.rows.map(r => ({
            ...r,
            [`isEditing${field}`]: r.Id === id
        }));
    }

    handleFieldChange(event) {
        const field = event.target.dataset.field;
        const id = event.target.dataset.id;
        const value = event.target.value;

        this.rows = this.rows.map(r =>
            r.Id === id ? { ...r, [field]: value } : r
        );
    }

    // Auto save when clicking outside
    handleBlur(event) {
        const field = event.target.dataset.field;
        const id = event.target.dataset.id;
        this.saveEdit(id, field);
    }

    async saveEdit(id, field) {
        const row = this.rows.find(r => r.Id === id);
        if (!row) return;

        try {
            await updateTask({
                taskId: id,
                field,
                value: row[field]
            });

            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Success',
                    message: 'Task updated',
                    variant: 'success'
                })
            );

            this.load(); // reload to refresh colors
        } catch (error) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Error',
                    message: 'Failed to update task',
                    variant: 'error'
                })
            );
        }
    }

    // --------------------
    // Row actions
    // --------------------
    handleRowAction(event) {
        const action = event.detail.value;
        const recordId = event.currentTarget.dataset.id;

        if (action === 'view') {
            this.handleOpenRecord({
                currentTarget: { dataset: { id: recordId } },
                stopPropagation() {}
            });
        }

        if (action === 'edit') {
            this[NavigationMixin.Navigate]({
                type: 'standard__recordPage',
                attributes: {
                    recordId,
                    objectApiName: 'Task',
                    actionName: 'edit'
                }
            });
        }

        if (action === 'delete') {
            this.deleteRecord(recordId);
        }
    }

    async deleteRecord(recordId) {
        try {
            await deleteTask({ taskId: recordId });
            this.load();
        } catch (error) {
            console.error(error);
        }
    }
}