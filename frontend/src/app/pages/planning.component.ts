import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { interval, Subscription } from 'rxjs';
import { ApiService } from '../core/api.service';
import { MrpRecord, MrpRun, PlannedOrder } from '../core/models';
import { NotificationService } from '../core/notification.service';

@Component({
  selector: 'app-planning',
  standalone: true,
  imports: [DatePipe, DecimalPipe, RouterLink],
  template: `
    <div class="page-head">
      <div>
        <h1 class="page-title">Material planning</h1>
        <p class="page-meta">
          <strong>{{ planned().length }}</strong> planned orders
          @if (lateCount() > 0) {
            <span class="dot">&middot;</span>
            <span class="alert-inline">{{ lateCount() }} release overdue</span>
          }
          <span class="dot">&middot;</span>
          <strong>{{ lastRun()?.demandCount ?? 0 }}</strong> open demands
          @if (lastRun(); as run) {
            <span class="dot">&middot;</span>
            last run <span class="mono">{{ run.startedAtUtc | date: 'HH:mm' }}</span>
          }
        </p>
      </div>
      <div class="page-actions">
        <button type="button" class="link-btn" (click)="refresh()" [disabled]="running()">Refresh</button>
        <button type="button" (click)="run()" [disabled]="running()">{{ running() ? 'Running…' : 'Run MRP' }}</button>
      </div>
    </div>

    @if (lastRun()?.warnings?.length) {
      <div class="warn-note" role="alert">
        @for (w of lastRun()!.warnings; track $index) {
          <div>{{ w }}</div>
        }
      </div>
    }

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">Planned orders</h2>
        @if (planned().length) {
          <span class="section-hint">Sorted by release window</span>
        }
      </div>

      @if (planned().length) {
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th class="num">Qty</th>
                <th>Release</th>
                <th>Due</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              @for (p of planned(); track p.id) {
                <tr [class.late]="p.isLate">
                  <td class="code">{{ p.itemCode }}</td>
                  <td class="num">{{ p.quantity | number }}</td>
                  <td class="mono">{{ p.releaseDate | date: 'MMM d, yyyy' }}</td>
                  <td class="mono">{{ p.dueDate | date: 'MMM d, yyyy' }}</td>
                  <td>
                    @if (p.isLate) {
                      <span class="status-late">release overdue</span>
                    } @else {
                      <span class="status-ok">on schedule</span>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div class="empty-note">
          <span>No planned orders yet — place a sales order and run MRP.</span>
          <button type="button" class="link-btn" routerLink="/orders">Go to orders</button>
        </div>
      }
    </section>

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">Time-phased sheet</h2>
        @if (records().length) {
          <select class="inline-select" aria-label="Select item" (change)="recordItem.set(+$any($event.target).value)">
            @for (r of records(); track r.itemId) {
              <option [value]="r.itemId" [selected]="r.itemId === record()?.itemId">{{ r.itemCode }} (LLC {{ r.lowLevelCode }})</option>
            }
          </select>
        } @else {
          <span class="section-hint">Run MRP to inspect weekly buckets</span>
        }
      </div>

      @if (record(); as r) {
        <div class="table-scroll">
          <table class="mrp-sheet">
            <thead>
              <tr>
                <th>Week</th>
                @for (w of weeks(); track w) { <th class="num">W{{ w }}</th> }
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Gross requirements</th>
                @for (v of r.grossRequirements; track $index) { <td class="num" [class.zero]="!v">{{ v ? (v | number) : '·' }}</td> }
              </tr>
              <tr>
                <th>Projected available</th>
                @for (v of r.projectedAvailable; track $index) { <td class="num" [class.low-stock]="v < 0">{{ v | number }}</td> }
              </tr>
              <tr>
                <th>Net requirements</th>
                @for (v of r.netRequirements; track $index) { <td class="num" [class.zero]="!v">{{ v ? (v | number) : '·' }}</td> }
              </tr>
              <tr>
                <th>Planned receipts</th>
                @for (v of r.plannedReceipts; track $index) { <td class="num" [class.zero]="!v">{{ v ? (v | number) : '·' }}</td> }
              </tr>
              <tr class="row-release">
                <th>Planned releases</th>
                @for (v of r.plannedReleases; track $index) { <td class="num" [class.zero]="!v">{{ v ? (v | number) : '·' }}</td> }
              </tr>
            </tbody>
          </table>
        </div>
      }
    </section>

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">Run log</h2>
        <span class="section-hint">{{ runs().length }} recorded</span>
      </div>

      @if (runs().length) {
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Started</th>
                <th>Trigger</th>
                <th class="num">Demands</th>
                <th class="num">Planned</th>
                <th class="num">Late</th>
                <th class="num">ms</th>
              </tr>
            </thead>
            <tbody>
              @for (r of runs(); track r.id) {
                <tr>
                  <td class="mono">{{ r.startedAtUtc | date: 'MMM d, HH:mm:ss' }}</td>
                  <td class="mono muted">{{ r.trigger }}</td>
                  <td class="num">{{ r.demandCount }}</td>
                  <td class="num">{{ r.plannedOrderCount }}</td>
                  <td class="num" [class.low-stock]="r.lateOrderCount > 0">{{ r.lateOrderCount }}</td>
                  <td class="num muted">{{ r.durationMs }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div class="empty-note">
          <span>No MRP runs recorded yet.</span>
        </div>
      }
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
        this.notify.ok(`MRP finished — ${res.run.plannedOrderCount} planned orders.`);
        this.running.set(false);
        this.refresh();
      },
      error: () => this.running.set(false),
    });
  }
}
