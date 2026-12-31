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
    <div class="page-head">
      <div>
        <h1 class="page-title">Items &amp; bill of materials</h1>
        <p class="page-meta">
          <strong>{{ filtered().length }}</strong> items
          <span class="dot">&middot;</span>
          click a row to edit stock or components
        </p>
      </div>
      @if (selected()) {
        <div class="page-actions">
          <button type="button" class="link-btn" (click)="startNewItem(codeInput)">+ New item</button>
        </div>
      }
    </div>

    <div class="workspace">
      <div class="workspace-main">
        <div class="filter-row">
          <div class="filter-inputs">
            <input class="filter-input" [value]="search()" placeholder="Filter by code or name…" (input)="search.set($any($event.target).value)" />
            <select class="filter-select" aria-label="Filter by type" [value]="typeFilter()" (change)="typeFilter.set($any($event.target).value)">
              <option value="All">All types</option>
              @for (t of types; track t) {
                <option [value]="t">{{ typeLabel(t) }}</option>
              }
            </select>
          </div>
          @if (search() || typeFilter() !== 'All') {
            <button type="button" class="link-btn" (click)="resetFilters()">Clear</button>
          }
        </div>

        @if (filtered().length) {
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Type</th>
                  <th class="num">On hand</th>
                  <th class="num">Safety</th>
                  <th class="num">Lead</th>
                  <th class="num">Lot</th>
                </tr>
              </thead>
              <tbody>
                @for (i of filtered(); track i.id) {
                  <tr class="clickable" [class.selected]="selected()?.id === i.id" (click)="select(i)">
                    <td class="code">{{ i.code }}</td>
                    <td>{{ i.name }}</td>
                    <td class="muted">{{ typeLabel(i.type) }}</td>
                    <td class="num" [class.low-stock]="i.onHand < i.safetyStock">{{ i.onHand | number }} {{ i.unit }}</td>
                    <td class="num muted">{{ i.safetyStock | number }}</td>
                    <td class="num">{{ i.leadTimeWeeks }}w</td>
                    <td class="num muted">{{ i.lotSize ? (i.lotSize | number) : 'L4L' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="empty-note">
            <span>{{ items().length ? 'No items match this filter.' : 'No items defined yet.' }}</span>
            <button type="button" class="link-btn" (click)="startNewItem(codeInput)">Create item &rarr;</button>
          </div>
        }
      </div>

      <aside class="workspace-side">
        <form class="side-block" [formGroup]="form" (ngSubmit)="save()">
          <div class="side-head">
            <h2 class="side-title">{{ selected() ? selected()!.code : 'New item' }}</h2>
            @if (selected()) {
              <button type="button" class="link-btn" (click)="clear()">Cancel</button>
            }
          </div>
          <div class="form-grid">
            <label>Code <input #codeInput formControlName="code" placeholder="BOLT-M6" /></label>
            <label>Unit <input formControlName="unit" /></label>
            <label class="span-2">Name <input formControlName="name" placeholder="Hex bolt M6" /></label>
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
          <div class="form-foot">
            <div>
              @if (selected()) {
                <button type="button" class="link-btn danger" (click)="remove()">Delete</button>
              }
            </div>
            <button type="submit" [disabled]="form.invalid">{{ selected() ? 'Save changes' : 'Create item' }}</button>
          </div>
        </form>

        @if (selected(); as item) {
          <div class="side-block">
            <div class="side-head">
              <h2 class="side-title">Stock movement</h2>
              <span class="mono muted">{{ item.onHand | number }} {{ item.unit }}</span>
            </div>
            <div class="inline-3">
              <label>Delta <input type="number" #qty placeholder="+10" /></label>
              <label>Reason <input #reason placeholder="Receipt" /></label>
              <button type="button" (click)="adjust(item, +qty.value, reason.value, qty, reason)">Post</button>
            </div>
          </div>

          <div class="side-block">
            <div class="side-head">
              <h2 class="side-title">Components</h2>
              <span class="section-hint">{{ bom().length }} lines</span>
            </div>
            @if (bom().length) {
              <table class="bom-table">
                <tbody>
                  @for (l of bom(); track l.id) {
                    <tr>
                      <td><span class="code" style="margin-right: 8px;">{{ l.childCode }}</span><span class="muted">{{ l.childName }}</span></td>
                      <td class="num">{{ l.quantityPer | number }} {{ l.unit }}</td>
                      <td class="num"><button type="button" class="link-btn danger" (click)="removeLine(item, l)">&times;</button></td>
                    </tr>
                  }
                </tbody>
              </table>
            } @else {
              <p class="section-hint" style="margin: 0;">Purchased item — no child components.</p>
            }
            <div class="inline-bom">
              <label>Add component
                <select #child>
                  @for (c of candidates(); track c.id) { <option [value]="c.id">{{ c.code }} — {{ c.name }}</option> }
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
