import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NotificationService } from './core/notification.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="app-frame">
      <header class="app-bar">
        <div class="app-brand">Mini ERP</div>
        <nav class="app-nav" aria-label="Main">
          <a routerLink="/planning" routerLinkActive="active">MRP</a>
          <a routerLink="/orders" routerLinkActive="active">Sales Orders</a>
          <a routerLink="/items" routerLinkActive="active">Items &amp; BOM</a>
        </nav>
      </header>

      @for (t of notify.toasts(); track t.id) {
        <div class="notice-bar" [class.error]="t.kind === 'error'" role="status">
          <span>{{ t.text }}</span>
          <button type="button" class="notice-dismiss" (click)="notify.dismiss(t.id)">Dismiss</button>
        </div>
      }

      <main class="app-main">
        <router-outlet />
      </main>
    </div>
  `,
})
export class AppComponent {
  readonly notify = inject(NotificationService);
}
