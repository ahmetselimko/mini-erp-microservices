import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { Item, SalesOrder } from '../core/models';
import { NotificationService } from '../core/notification.service';

function isoDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

type StatusFilter = 'All' | 'Confirmed' | 'Cancelled';

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, DecimalPipe],
  template: `
    <div class="toolbar">
      <div class="toolbar-left">
        <h1 class="toolbar-title">Sales Orders</h1>
        <span class="divider-v"></span>
        <div class="filter-group" role="tablist" aria-label="Filter by status">
          @for (tab of tabs; track tab) {
            <button type="button" [class.active]="statusFilter() === tab" (click)="statusFilter.set(tab)">{{ tab }}</button>
          }
        </div>
      </div>
      <div class="toolbar-right">
        <span class="stat-inline">Confirmed <strong>{{ confirmedCount() }}</strong></span>
        <span class="divider-v"></span>
        <span class="stat-inline">Total <strong>{{ orders().length }}</strong></span>
      </div>
    </div>

    <div class="split-pane">
      <div class="pane-main">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Order #</th>
                <th>Customer</th>
                <th>Item</th>
                <th class="num">Qty</th>
                <th>Due date</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (o of filtered(); track o.id) {
                <tr [class.cancelled]="o.status === 'Cancelled'">
                  <td class="mono">{{ o.orderNumber }}</td>
                  <td>{{ o.customerName }}</td>
                  <td class="mono">{{ o.itemCode }}</td>
                  <td class="num">{{ o.quantity | number }}</td>
                  <td class="mono">{{ o.dueDate | date: 'yyyy-MM-dd' }}</td>
                  <td class="no-strike">
                    <span [class.flag-ok]="o.status === 'Confirmed'" [class.flag-late]="o.status === 'Cancelled'">{{ o.status }}</span>
                  </td>
                  <td class="num">
                    @if (o.status === 'Confirmed') {
                      <button type="button" class="text-btn danger-link" (click)="cancel(o)">Cancel</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
          @if (!filtered().length) {
            <div class="empty-state">
              <p>{{ statusFilter() === 'All' ? 'No sales orders yet.' : 'No orders match this filter.' }}</p>
              <div class="empty-state-actions">
                <button type="button" (click)="focusNewOrder(customerInput)">New order</button>
                @if (statusFilter() !== 'All') {
                  <button type="button" class="secondary" (click)="statusFilter.set('All')">Show all</button>
                }
              </div>
            </div>
          }
        </div>
      </div>

      <aside class="pane-side">
        <form class="pane-section" [formGroup]="form" (ngSubmit)="create()">
          <div class="pane-section-head">
            <h2 class="pane-section-title">New sales order</h2>
          </div>
          <div class="form-grid">
            <label class="span-2">Customer
              <input #customerInput formControlName="customerName" />
            </label>
            <label class="span-2">Item
              <select formControlName="itemId">
                @for (i of items(); track i.id) { <option [ngValue]="i.id">{{ i.code }} - {{ i.name }}</option> }
              </select>
            </label>
            <label>Quantity
              <input type="number" formControlName="quantity" />
            </label>
            <label>Due date
              <input type="date" formControlName="dueDate" [min]="today" />
            </label>
          </div>
          <div class="form-row">
            <span class="muted" style="font-size: 11.5px;">Auto-replans MRP</span>
            <button type="submit" [disabled]="form.invalid || saving()">{{ saving() ? 'Saving…' : 'Place order' }}</button>
          </div>
        </form>
      </aside>
    </div>
  `,
})
export class OrdersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly notify = inject(NotificationService);

  readonly tabs: StatusFilter[] = ['All', 'Confirmed', 'Cancelled'];
  readonly today = isoDate(0);
  readonly orders = signal<SalesOrder[]>([]);
  readonly items = signal<Item[]>([]);
  readonly saving = signal(false);
  readonly statusFilter = signal<StatusFilter>('All');

  readonly confirmedCount = computed(() => this.orders().filter(o => o.status === 'Confirmed').length);
  readonly filtered = computed(() => {
    const f = this.statusFilter();
    return f === 'All' ? this.orders() : this.orders().filter(o => o.status === f);
  });

  readonly form = inject(FormBuilder).nonNullable.group({
    customerName: ['', [Validators.required, Validators.minLength(2)]],
    itemId: [0, Validators.min(1)],
    quantity: [10, [Validators.required, Validators.min(0.001)]],
    dueDate: [isoDate(28), Validators.required],
  });

  ngOnInit() {
    this.load();
    this.api.items().subscribe(items => {
      const sellable = items.filter(i => i.type === 'FinishedGood');
      this.items.set(sellable.length ? sellable : items);
      if (this.items().length) this.form.controls.itemId.setValue(this.items()[0].id);
    });
  }

  load() { this.api.orders().subscribe(o => this.orders.set(o)); }

  focusNewOrder(input: HTMLInputElement) {
    input.focus();
  }

  create() {
    this.saving.set(true);
    this.api.createOrder(this.form.getRawValue()).subscribe({
      next: o => {
        this.notify.ok(`${o.orderNumber} placed.`);
        this.orders.update(list => [...list, o].sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
        this.form.controls.customerName.reset();
        this.saving.set(false);
      },
      error: () => this.saving.set(false),
    });
  }

  cancel(o: SalesOrder) {
    if (!confirm(`Cancel ${o.orderNumber}?`)) return;
    this.api.cancelOrder(o.id).subscribe(updated => {
      this.notify.ok(`${updated.orderNumber} cancelled.`);
      this.orders.update(list => list.map(x => x.id === updated.id ? updated : x));
    });
  }
}
