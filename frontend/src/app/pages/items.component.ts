import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { BomLine, Item, ItemType } from '../core/models';
import { NotificationService } from '../core/notification.service';

@Component({
  selector: 'app-items',
  standalone: true,
  imports: [ReactiveFormsModule, DecimalPipe],
  template: `
    <h1>Items &amp; bill of materials</h1>

    <section class="grid two">
      <div class="card">
        <div class="row">
          <input placeholder="Search code or name" (input)="search.set($any($event.target).value)" />
        </div>
        <table>
          <thead><tr><th>Code</th><th>Name</th><th>Type</th><th class="num">On hand</th><th class="num">Safety</th><th class="num">Lead (wk)</th><th class="num">Lot</th></tr></thead>
          <tbody>
            @for (i of filtered(); track i.id) {
              <tr [class.selected]="selected()?.id === i.id" (click)="select(i)">
                <td><b>{{ i.code }}</b></td><td>{{ i.name }}</td><td>{{ i.type }}</td>
                <td class="num">{{ i.onHand | number }} {{ i.unit }}</td><td class="num">{{ i.safetyStock | number }}</td>
                <td class="num">{{ i.leadTimeWeeks }}</td><td class="num">{{ i.lotSize ? (i.lotSize | number) : 'L4L' }}</td>
              </tr>
            } @empty { <tr><td colspan="7" class="muted">No items.</td></tr> }
          </tbody>
        </table>
      </div>

      <div class="stack">
        <form class="card" [formGroup]="form" (ngSubmit)="save()">
          <h2>{{ selected() ? 'Edit ' + selected()!.code : 'New item' }}</h2>
          <div class="fields">
            <label>Code <input formControlName="code" /></label>
            <label>Name <input formControlName="name" /></label>
            <label>Type
              <select formControlName="type">
                @for (t of types; track t) { <option [value]="t">{{ t }}</option> }
              </select>
            </label>
            <label>Unit <input formControlName="unit" /></label>
            <label>Lead time (weeks) <input type="number" formControlName="leadTimeWeeks" /></label>
            <label>Lot size (0 = lot-for-lot) <input type="number" formControlName="lotSize" /></label>
            <label>On hand <input type="number" formControlName="onHand" /></label>
            <label>Safety stock <input type="number" formControlName="safetyStock" /></label>
          </div>
          <div class="row">
            <button type="submit" [disabled]="form.invalid">Save</button>
            @if (selected()) {
              <button type="button" class="ghost" (click)="clear()">New</button>
              <button type="button" class="danger" (click)="remove()">Delete</button>
            }
          </div>
        </form>

        @if (selected(); as item) {
          <div class="card">
            <h2>Stock adjustment</h2>
            <div class="row">
              <input type="number" #qty placeholder="+ receive / - issue" />
              <input #reason placeholder="Reason" />
              <button (click)="adjust(item, +qty.value, reason.value)">Post</button>
            </div>
          </div>

          <div class="card">
            <h2>Components of {{ item.code }}</h2>
            <table>
              <thead><tr><th>Component</th><th class="num">Qty per</th><th></th></tr></thead>
              <tbody>
                @for (l of bom(); track l.id) {
                  <tr><td>{{ l.childCode }} · {{ l.childName }}</td><td class="num">{{ l.quantityPer | number }} {{ l.unit }}</td>
                    <td><button class="link" (click)="removeLine(item, l)">remove</button></td></tr>
                } @empty { <tr><td colspan="3" class="muted">No components (purchased item).</td></tr> }
              </tbody>
            </table>
            <div class="row">
              <select #child>
                @for (c of candidates(); track c.id) { <option [value]="c.id">{{ c.code }}</option> }
              </select>
              <input type="number" #per value="1" step="0.1" />
              <button (click)="addLine(item, +child.value, +per.value)">Add</button>
            </div>
          </div>
        }
      </div>
    </section>
  `,
})
export class ItemsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly notify = inject(NotificationService);
  private readonly fb = inject(FormBuilder);

  readonly types: ItemType[] = ['FinishedGood', 'SubAssembly', 'Component', 'RawMaterial'];
  readonly items = signal<Item[]>([]);
  readonly search = signal('');
  readonly selected = signal<Item | null>(null);
  readonly bom = signal<BomLine[]>([]);

  readonly filtered = computed(() => {
    const s = this.search().trim().toLowerCase();
    return s ? this.items().filter(i => i.code.toLowerCase().includes(s) || i.name.toLowerCase().includes(s)) : this.items();
  });
  readonly candidates = computed(() => this.items().filter(i => i.id !== this.selected()?.id));

  readonly form = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(32)]],
    name: ['', [Validators.required, Validators.maxLength(128)]],
    type: ['Component' as ItemType, Validators.required],
    unit: ['pcs'],
    leadTimeWeeks: [1, [Validators.min(0), Validators.max(52)]],
    lotSize: [0, Validators.min(0)],
    onHand: [0, Validators.min(0)],
    safetyStock: [0, Validators.min(0)],
  });

  ngOnInit() { this.load(); }

  load() { this.api.items().subscribe(items => this.items.set(items)); }

  select(item: Item) {
    this.selected.set(item);
    this.form.setValue({
      code: item.code, name: item.name, type: item.type, unit: item.unit,
      leadTimeWeeks: item.leadTimeWeeks, lotSize: item.lotSize, onHand: item.onHand, safetyStock: item.safetyStock,
    });
    this.api.bom(item.id).subscribe(lines => this.bom.set(lines));
  }

  clear() {
    this.selected.set(null);
    this.bom.set([]);
    this.form.reset();
  }

  save() {
    const value = this.form.getRawValue();
    const current = this.selected();
    const call = current ? this.api.updateItem(current.id, value) : this.api.createItem(value);
    call.subscribe(item => {
      this.notify.ok(`Saved ${item.code}.`);
      this.items.update(list => current ? list.map(i => i.id === item.id ? item : i) : [...list, item].sort((a, b) => a.code.localeCompare(b.code)));
      this.select(item);
    });
  }

  remove() {
    const item = this.selected();
    if (!item || !confirm(`Delete ${item.code}?`)) return;
    this.api.deleteItem(item.id).subscribe(() => {
      this.notify.ok(`Deleted ${item.code}.`);
      this.items.update(list => list.filter(i => i.id !== item.id));
      this.clear();
    });
  }

  adjust(item: Item, quantity: number, reason: string) {
    if (!quantity || !reason.trim()) { this.notify.error('Enter a quantity and a reason.'); return; }
    this.api.adjustStock(item.id, quantity, reason).subscribe(updated => {
      this.notify.ok(`${updated.code}: ${updated.onHand} ${updated.unit} on hand.`);
      this.items.update(list => list.map(i => i.id === updated.id ? updated : i));
      this.select(updated);
    });
  }

  addLine(item: Item, childId: number, quantityPer: number) {
    this.api.addBomLine(item.id, childId, quantityPer).subscribe(line => this.bom.update(b => [...b, line]));
  }

  removeLine(item: Item, line: BomLine) {
    this.api.removeBomLine(item.id, line.id).subscribe(() => this.bom.update(b => b.filter(l => l.id !== line.id)));
  }
}
