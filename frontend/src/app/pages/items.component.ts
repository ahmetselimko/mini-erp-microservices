import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { BomLine, Item, ItemType } from '../core/models';
import { NotificationService } from '../core/notification.service';

const TYPE_LABELS: Record<ItemType, string> = {
  FinishedGood: 'Finished good',
  SubAssembly: 'Sub-assembly',
  Component: 'Component',
  RawMaterial: 'Raw material',
};

@Component({
  selector: 'app-items',
  standalone: true,
  imports: [ReactiveFormsModule, DecimalPipe],
  template: `
    <div class="toolbar">
      <div class="toolbar-left">
        <h1 class="toolbar-title">Items &amp; BOM</h1>
        <span class="divider-v"></span>
        <input class="input-sm" style="width: 190px;" [value]="search()" placeholder="Filter code or name…" (input)="search.set($any($event.target).value)" />
        <select class="input-sm" aria-label="Filter by type" [value]="typeFilter()" (change)="typeFilter.set($any($event.target).value)">
          <option value="All">All types</option>
          @for (t of types; track t) {
            <option [value]="t">{{ typeLabel(t) }}</option>
          }
        </select>
      </div>
      <div class="toolbar-right">
        <span class="stat-inline">Items <strong>{{ filtered().length }}</strong></span>
        @if (selected()) {
          <span class="divider-v"></span>
          <button type="button" class="secondary" (click)="startNewItem(codeInput)">New item</button>
        }
      </div>
    </div>

    <div class="split-pane">
      <div class="pane-main">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Type</th>
                <th class="num">On hand</th>
                <th class="num">Safety</th>
                <th class="num">Lead (wk)</th>
                <th class="num">Lot</th>
              </tr>
            </thead>
            <tbody>
              @for (i of filtered(); track i.id) {
                <tr class="clickable" [class.selected]="selected()?.id === i.id" (click)="select(i)">
                  <td class="mono">{{ i.code }}</td>
                  <td>{{ i.name }}</td>
                  <td class="muted">{{ typeLabel(i.type) }}</td>
                  <td class="num" [class.low-stock]="i.onHand < i.safetyStock">{{ i.onHand | number }} {{ i.unit }}</td>
                  <td class="num">{{ i.safetyStock | number }}</td>
                  <td class="num">{{ i.leadTimeWeeks }}</td>
                  <td class="num">{{ i.lotSize ? (i.lotSize | number) : 'L4L' }}</td>
                </tr>
              }
            </tbody>
          </table>
          @if (!filtered().length) {
            <div class="empty-state">
              <p>{{ items().length ? 'No items match the current filter.' : 'No items yet.' }}</p>
              <div class="empty-state-actions">
                <button type="button" (click)="startNewItem(codeInput)">New item</button>
                @if (search() || typeFilter() !== 'All') {
                  <button type="button" class="secondary" (click)="resetFilters()">Clear filters</button>
                }
              </div>
            </div>
          }
        </div>
      </div>

      <aside class="pane-side">
        <form class="pane-section" [formGroup]="form" (ngSubmit)="save()">
          <div class="pane-section-head">
            <h2 class="pane-section-title">{{ selected() ? 'Edit ' + selected()!.code : 'New item' }}</h2>
          </div>
          <div class="form-grid">
            <label>Code <input #codeInput formControlName="code" /></label>
            <label>Unit <input formControlName="unit" /></label>
            <label class="span-2">Name <input formControlName="name" /></label>
            <label class="span-2">Type
              <select formControlName="type">
                @for (t of types; track t) { <option [value]="t">{{ typeLabel(t) }}</option> }
              </select>
            </label>
            <label>Lead time (wk) <input type="number" formControlName="leadTimeWeeks" /></label>
            <label>Lot size (0 = L4L) <input type="number" formControlName="lotSize" /></label>
            <label>On hand <input type="number" formControlName="onHand" /></label>
            <label>Safety stock <input type="number" formControlName="safetyStock" /></label>
          </div>
          <div class="form-row">
            <div>
              @if (selected()) {
                <button type="button" class="danger" (click)="remove()">Delete</button>
              }
            </div>
            <div class="form-row-end">
              @if (selected()) {
                <button type="button" class="secondary" (click)="clear()">Cancel</button>
              }
              <button type="submit" [disabled]="form.invalid">{{ selected() ? 'Save' : 'Create' }}</button>
            </div>
          </div>
        </form>

        @if (selected(); as item) {
          <div class="pane-section">
            <div class="pane-section-head">
              <h2 class="pane-section-title">Stock adjustment</h2>
              <span class="mono muted">{{ item.onHand | number }} {{ item.unit }}</span>
            </div>
            <div class="inline-3">
              <label>Delta (+/-) <input type="number" #qty placeholder="+10" /></label>
              <label>Reason <input #reason placeholder="Receipt" /></label>
              <button type="button" (click)="adjust(item, +qty.value, reason.value, qty, reason)">Post</button>
            </div>
          </div>

          <div class="pane-section">
            <div class="pane-section-head">
              <h2 class="pane-section-title">BOM ({{ bom().length }})</h2>
            </div>
            <table class="compact-table">
              <thead>
                <tr>
                  <th>Component</th>
                  <th class="num">Qty</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (l of bom(); track l.id) {
                  <tr>
                    <td><span class="mono">{{ l.childCode }}</span> {{ l.childName }}</td>
                    <td class="num">{{ l.quantityPer | number }} {{ l.unit }}</td>
                    <td class="num"><button type="button" class="text-btn danger-link" (click)="removeLine(item, l)">Remove</button></td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="empty-row">No components (purchased).</td></tr>
                }
              </tbody>
            </table>
            <div class="inline-bom">
              <label>Component
                <select #child>
                  @for (c of candidates(); track c.id) { <option [value]="c.id">{{ c.code }} - {{ c.name }}</option> }
                </select>
              </label>
              <label>Qty <input type="number" #per value="1" step="0.1" /></label>
              <button type="button" (click)="addLine(item, +child.value, +per.value)">Add</button>
            </div>
          </div>
        }
      </aside>
    </div>
  `,
})
export class ItemsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly notify = inject(NotificationService);
  private readonly fb = inject(FormBuilder);

  readonly types: ItemType[] = ['FinishedGood', 'SubAssembly', 'Component', 'RawMaterial'];
  readonly items = signal<Item[]>([]);
  readonly search = signal('');
  readonly typeFilter = signal<string>('All');
  readonly selected = signal<Item | null>(null);
  readonly bom = signal<BomLine[]>([]);

  readonly filtered = computed(() => {
    const s = this.search().trim().toLowerCase();
    const t = this.typeFilter();
    return this.items().filter(i => {
      if (t !== 'All' && i.type !== t) return false;
      return !s || i.code.toLowerCase().includes(s) || i.name.toLowerCase().includes(s);
    });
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

  typeLabel(type: ItemType): string {
    return TYPE_LABELS[type] ?? type;
  }

  load() { this.api.items().subscribe(items => this.items.set(items)); }

  startNewItem(input: HTMLInputElement) {
    this.clear();
    input.focus();
  }

  resetFilters() {
    this.search.set('');
    this.typeFilter.set('All');
  }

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

  adjust(item: Item, quantity: number, reason: string, qtyInput: HTMLInputElement, reasonInput: HTMLInputElement) {
    if (!quantity || !reason.trim()) { this.notify.error('Enter a quantity and a reason.'); return; }
    this.api.adjustStock(item.id, quantity, reason).subscribe(updated => {
      this.notify.ok(`${updated.code}: ${updated.onHand} ${updated.unit} on hand.`);
      this.items.update(list => list.map(i => i.id === updated.id ? updated : i));
      this.select(updated);
      qtyInput.value = '';
      reasonInput.value = '';
    });
  }

  addLine(item: Item, childId: number, quantityPer: number) {
    this.api.addBomLine(item.id, childId, quantityPer).subscribe(line => this.bom.update(b => [...b, line]));
  }

  removeLine(item: Item, line: BomLine) {
    this.api.removeBomLine(item.id, line.id).subscribe(() => this.bom.update(b => b.filter(l => l.id !== line.id)));
  }
}
