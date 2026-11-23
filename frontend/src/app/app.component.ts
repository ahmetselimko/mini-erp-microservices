import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NotificationService } from './core/notification.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="topbar">
      <span class="brand">Mini ERP</span>
      <nav>
        <a routerLink="/planning" routerLinkActive="active">MRP</a>
        <a routerLink="/orders" routerLinkActive="active">Sales orders</a>
        <a routerLink="/items" routerLinkActive="active">Items &amp; BOM</a>
      </nav>
    </header>
    <main><router-outlet /></main>
    <div class="toasts">
      @for (t of notify.toasts(); track t.id) {
        <div class="toast" [class.error]="t.kind === 'error'" (click)="notify.dismiss(t.id)">{{ t.text }}</div>
      }
    </div>
  `,
})
export class AppComponent {
  readonly notify = inject(NotificationService);
}
