import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { interval, Subscription } from 'rxjs';
import { ApiService } from '../core/api.service';
import { MrpRecord, MrpRun, PlannedOrder } from '../core/models';
import { NotificationService } from '../core/notification.service';

@Component({
  selector: 'app-planning',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  template: `
    <div class="row between">
      <h1>Material requirements planning</h1>
      <button (click)="run()" [disabled]="running()">{{ running() ? 'Running…' : 'Run MRP now' }}</button>
    </div>

    <section class="kpis">
      <div class="kpi"><span>Planned orders</span><b>{{ planned().length }}</b></div>
      <div class="kpi" [class.bad]="lateCount() > 0"><span>Release overdue</span><b>{{ lateCount() }}</b></div>
      <div class="kpi"><span>Open demand lines</span><b>{{ lastRun()?.demandCount ?? '–' }}</b></div>
      <div class="kpi"><span>Last run</span><b>{{ lastRun() ? (lastRun()!.startedAtUtc | date: 'HH:mm:ss') : '–' }}</b></div>
    </section>

    @if (lastRun()?.warnings?.length) {
      <div class="card warn">
        @for (w of lastRun()!.warnings; track $index) { <div>⚠ {{ w }}</div> }
      </div>
    }

    <section class="card">
      <h2>Planned orders</h2>
      <table>
        <thead><tr><th>Item</th><th class="num">Quantity</th><th>Release</th><th>Due</th><th></th></tr></thead>
        <tbody>
          @for (p of planned(); track p.id) {
            <tr [class.late]="p.isLate">
              <td><b>{{ p.itemCode }}</b></td><td class="num">{{ p.quantity | number }}</td>
              <td>{{ p.releaseDate | date: 'mediumDate' }}</td><td>{{ p.dueDate | date: 'mediumDate' }}</td>
              <td>@if (p.isLate) { <span class="badge bad">release overdue</span> }</td>
            </tr>
          } @empty { <tr><td colspan="5" class="muted">Nothing to plan. Place a sales order, then run MRP.</td></tr> }
        </tbody>
      </table>
    </section>

    @if (records().length) {
      <section class="card">
        <div class="row between">
          <h2>MRP record</h2>
          <select (change)="recordItem.set(+$any($event.target).value)">
            @for (r of records(); track r.itemId) { <option [value]="r.itemId" [selected]="r.itemId === record()?.itemId">{{ r.itemCode }} (LLC {{ r.lowLevelCode }})</option> }
          </select>
        </div>
        @if (record(); as r) {
          <div class="scroll">
            <table class="mrp">
              <thead><tr><th>Week</th>@for (w of weeks(); track w) { <th class="num">{{ w }}</th> }</tr></thead>
              <tbody>
                <tr><th>Gross requirements</th>@for (v of r.grossRequirements; track $index) { <td class="num">{{ v || '' }}</td> }</tr>
                <tr><th>Projected available</th>@for (v of r.projectedAvailable; track $index) { <td class="num">{{ v }}</td> }</tr>
                <tr><th>Net requirements</th>@for (v of r.netRequirements; track $index) { <td class="num">{{ v || '' }}</td> }</tr>
                <tr><th>Planned receipts</th>@for (v of r.plannedReceipts; track $index) { <td class="num strong">{{ v || '' }}</td> }</tr>
                <tr><th>Planned releases</th>@for (v of r.plannedReleases; track $index) { <td class="num strong">{{ v || '' }}</td> }</tr>
              </tbody>
            </table>
          </div>
        }
      </section>
    }

    <section class="card">
      <h2>Run history</h2>
      <table>
        <thead><tr><th>Started</th><th>Trigger</th><th class="num">Demands</th><th class="num">Planned</th><th class="num">Late</th><th class="num">ms</th></tr></thead>
        <tbody>
          @for (r of runs(); track r.id) {
            <tr><td>{{ r.startedAtUtc | date: 'medium' }}</td><td>{{ r.trigger }}</td><td class="num">{{ r.demandCount }}</td>
              <td class="num">{{ r.plannedOrderCount }}</td><td class="num">{{ r.lateOrderCount }}</td><td class="num">{{ r.durationMs }}</td></tr>
          } @empty { <tr><td colspan="6" class="muted">No runs yet.</td></tr> }
        </tbody>
      </table>
    </section>
  `,
})
export class PlanningComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly notify = inject(NotificationService);
  private poll?: Subscription;

  readonly planned = signal<PlannedOrder[]>([]);
  readonly runs = signal<MrpRun[]>([]);
  readonly records = signal<MrpRecord[]>([]);
  readonly recordItem = signal<number | null>(null);
  readonly running = signal(false);

  readonly lastRun = computed<MrpRun | null>(() => this.runs()[0] ?? null);
  readonly lateCount = computed(() => this.planned().filter(p => p.isLate).length);
  readonly record = computed<MrpRecord | null>(() => {
    const id = this.recordItem();
    return this.records().find(r => r.itemId === id) ?? this.records()[0] ?? null;
  });
  readonly weeks = computed(() => {
    const r = this.record();
    return r ? r.grossRequirements.map((_, i) => i) : [];
  });

  ngOnInit() {
    this.refresh();
    // Event-driven replans happen in the background; refresh to pick them up.
    this.poll = interval(10_000).subscribe(() => this.refresh());
  }

  ngOnDestroy() { this.poll?.unsubscribe(); }

  refresh() {
    this.api.plannedOrders().subscribe(p => this.planned.set(p));
    this.api.runs().subscribe(r => this.runs.set(r));
  }

  run() {
    this.running.set(true);
    this.api.runMrp().subscribe({
      next: res => {
        this.records.set(res.records.filter(r => r.grossRequirements.some(v => v > 0) || r.plannedReceipts.some(v => v > 0)));
        this.notify.ok(`MRP finished: ${res.run.plannedOrderCount} planned orders.`);
        this.running.set(false);
        this.refresh();
      },
      error: () => this.running.set(false),
    });
  }
}
