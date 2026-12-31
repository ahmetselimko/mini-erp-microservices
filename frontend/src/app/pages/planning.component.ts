import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { interval, Subscription } from 'rxjs';
import { ApiService } from '../core/api.service';
import { MrpRecord, MrpRun, PlannedOrder } from '../core/models';
import { NotificationService } from '../core/notification.service';

type PlanningTab = 'orders' | 'grid' | 'history';

@Component({
  selector: 'app-planning',
  standalone: true,
  imports: [DatePipe, DecimalPipe, RouterLink],
  template: `
    <div class="toolbar">
      <div class="toolbar-left">
        <h1 class="toolbar-title">MRP</h1>
        <span class="divider-v"></span>
        <button type="button" (click)="run()" [disabled]="running()">{{ running() ? 'Running…' : 'Run MRP' }}</button>
        <button type="button" class="secondary" (click)="refresh()" [disabled]="running()">Refresh</button>
      </div>
      <div class="toolbar-right">
        <span class="stat-inline">Planned <strong>{{ planned().length }}</strong></span>
        <span class="divider-v"></span>
        <span class="stat-inline" [class.bad]="lateCount() > 0">Overdue <strong>{{ lateCount() }}</strong></span>
        <span class="divider-v"></span>
        <span class="stat-inline">Demands <strong>{{ lastRun()?.demandCount ?? '—' }}</strong></span>
        <span class="divider-v"></span>
        <span class="stat-inline">Last run <strong>{{ lastRun() ? (lastRun()!.startedAtUtc | date: 'HH:mm:ss') : '—' }}</strong></span>
      </div>
    </div>

    @if (lastRun()?.warnings?.length) {
      <div class="warn-strip" role="alert">
        @for (w of lastRun()!.warnings; track $index) {
          <div>Warning: {{ w }}</div>
        }
      </div>
    }

    <div class="subtabs" role="tablist">
      <button type="button" [class.active]="tab() === 'orders'" (click)="tab.set('orders')">
        Planned orders <span class="subtab-count">{{ planned().length }}</span>
      </button>
      <button type="button" [class.active]="tab() === 'grid'" (click)="tab.set('grid')">
        Time-phased grid <span class="subtab-count">{{ records().length }}</span>
      </button>
      <button type="button" [class.active]="tab() === 'history'" (click)="tab.set('history')">
        Run history <span class="subtab-count">{{ runs().length }}</span>
      </button>
    </div>

    @if (tab() === 'orders') {
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item code</th>
              <th class="num">Quantity</th>
              <th>Release date</th>
              <th>Due date</th>
              <th>Schedule</th>
            </tr>
          </thead>
          <tbody>
            @for (p of planned(); track p.id) {
              <tr [class.late]="p.isLate">
                <td class="mono">{{ p.itemCode }}</td>
                <td class="num">{{ p.quantity | number }}</td>
                <td class="mono">{{ p.releaseDate | date: 'yyyy-MM-dd' }}</td>
                <td class="mono">{{ p.dueDate | date: 'yyyy-MM-dd' }}</td>
                <td>
                  @if (p.isLate) {
                    <span class="flag-late">Overdue</span>
                  } @else {
                    <span class="flag-ok">On time</span>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
        @if (!planned().length) {
          <div class="empty-state">
            <p>No planned orders yet. Place a sales order and run MRP.</p>
            <div class="empty-state-actions">
              <button type="button" (click)="run()" [disabled]="running()">Run MRP</button>
              <button type="button" class="secondary" routerLink="/orders">New sales order</button>
            </div>
          </div>
        }
      </div>
    }

    @if (tab() === 'grid') {
      @if (records().length) {
        <div class="pane-bar">
          <div class="toolbar-left">
            <label style="flex-direction: row; align-items: center; gap: 6px;">
              Item:
              <select class="input-sm" (change)="recordItem.set(+$any($event.target).value)">
                @for (r of records(); track r.itemId) {
                  <option [value]="r.itemId" [selected]="r.itemId === record()?.itemId">{{ r.itemCode }} (LLC {{ r.lowLevelCode }})</option>
                }
              </select>
            </label>
          </div>
        </div>
        @if (record(); as r) {
          <div class="table-wrap">
            <table class="mrp-grid">
              <thead>
                <tr>
                  <th>Bucket</th>
                  @for (w of weeks(); track w) { <th class="num">W{{ w }}</th> }
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th>Gross requirements</th>
                  @for (v of r.grossRequirements; track $index) { <td class="num" [class.zero]="!v">{{ v ? (v | number) : '0' }}</td> }
                </tr>
                <tr>
                  <th>Projected available</th>
                  @for (v of r.projectedAvailable; track $index) { <td class="num" [class.low-stock]="v < 0">{{ v | number }}</td> }
                </tr>
                <tr>
                  <th>Net requirements</th>
                  @for (v of r.netRequirements; track $index) { <td class="num" [class.zero]="!v">{{ v ? (v | number) : '0' }}</td> }
                </tr>
                <tr>
                  <th>Planned receipts</th>
                  @for (v of r.plannedReceipts; track $index) { <td class="num" [class.zero]="!v">{{ v ? (v | number) : '0' }}</td> }
                </tr>
                <tr class="row-release">
                  <th>Planned releases</th>
                  @for (v of r.plannedReleases; track $index) { <td class="num" [class.zero]="!v">{{ v ? (v | number) : '0' }}</td> }
                </tr>
              </tbody>
            </table>
          </div>
        }
      } @else {
        <div class="empty-state">
          <p>Run MRP to generate the weekly time-phased grid.</p>
          <div class="empty-state-actions">
            <button type="button" (click)="run()" [disabled]="running()">Run MRP</button>
          </div>
        </div>
      }
    }

    @if (tab() === 'history') {
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Started (UTC)</th>
              <th>Trigger</th>
              <th class="num">Demands</th>
              <th class="num">Planned</th>
              <th class="num">Late</th>
              <th class="num">Duration (ms)</th>
            </tr>
          </thead>
          <tbody>
            @for (r of runs(); track r.id) {
              <tr>
                <td class="mono">{{ r.startedAtUtc | date: 'yyyy-MM-dd HH:mm:ss' }}</td>
                <td>{{ r.trigger }}</td>
                <td class="num">{{ r.demandCount }}</td>
                <td class="num">{{ r.plannedOrderCount }}</td>
                <td class="num" [class.low-stock]="r.lateOrderCount > 0">{{ r.lateOrderCount }}</td>
                <td class="num">{{ r.durationMs }}</td>
              </tr>
            }
          </tbody>
        </table>
        @if (!runs().length) {
          <div class="empty-state">
            <p>No MRP runs recorded yet.</p>
            <div class="empty-state-actions">
              <button type="button" (click)="run()" [disabled]="running()">Run MRP</button>
            </div>
          </div>
        }
      </div>
    }
  `,
})
export class PlanningComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly notify = inject(NotificationService);
  private poll?: Subscription;

  readonly tab = signal<PlanningTab>('orders');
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
