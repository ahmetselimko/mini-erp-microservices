import { Component, OnInit, inject, signal } from '@angular/core';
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

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, DecimalPipe],
  template: `
    <h1>Sales orders</h1>
    <p class="muted">Each confirmed or cancelled order is published to RabbitMQ; the planning service replans automatically.</p>

    <section class="grid two">
      <div class="card">
        <table>
          <thead><tr><th>Order</th><th>Customer</th><th>Item</th><th class="num">Qty</th><th>Due</th><th>Status</th><th></th></tr></thead>
          <tbody>
            @for (o of orders(); track o.id) {
              <tr [class.muted]="o.status === 'Cancelled'">
                <td><b>{{ o.orderNumber }}</b></td><td>{{ o.customerName }}</td><td>{{ o.itemCode }}</td>
                <td class="num">{{ o.quantity | number }}</td><td>{{ o.dueDate | date: 'mediumDate' }}</td>
                <td><span class="badge" [class.bad]="o.status === 'Cancelled'">{{ o.status }}</span></td>
                <td>@if (o.status === 'Confirmed') { <button class="link" (click)="cancel(o)">cancel</button> }</td>
              </tr>
            } @empty { <tr><td colspan="7" class="muted">No orders yet. Create one to drive the MRP.</td></tr> }
          </tbody>
        </table>
      </div>

      <form class="card" [formGroup]="form" (ngSubmit)="create()">
        <h2>New sales order</h2>
        <div class="fields">
          <label>Customer <input formControlName="customerName" /></label>
          <label>Item
            <select formControlName="itemId">
              @for (i of items(); track i.id) { <option [ngValue]="i.id">{{ i.code }} · {{ i.name }}</option> }
            </select>
          </label>
          <label>Quantity <input type="number" formControlName="quantity" /></label>
          <label>Due date <input type="date" formControlName="dueDate" [min]="today" /></label>
        </div>
        <button type="submit" [disabled]="form.invalid || saving()">Place order</button>
      </form>
    </section>
  `,
})
export class OrdersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly notify = inject(NotificationService);

  readonly today = isoDate(0);
  readonly orders = signal<SalesOrder[]>([]);
  readonly items = signal<Item[]>([]);
  readonly saving = signal(false);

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

  create() {
    this.saving.set(true);
    this.api.createOrder(this.form.getRawValue()).subscribe({
      next: o => {
        this.notify.ok(`${o.orderNumber} placed. Planning will update in a few seconds.`);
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
