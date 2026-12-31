import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NotificationService } from './core/notification.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <header class="site-head">
        <div class="brand-wrap">
          <a class="brand" routerLink="/planning">Mini ERP</a>
          <span class="brand-note">shop floor</span>
        </div>
        <nav class="nav" aria-label="Main">
          <a routerLink="/planning" routerLinkActive="active">Planning</a>
          <a routerLink="/orders" routerLinkActive="active">Orders</a>
          <a routerLink="/items" routerLinkActive="active">Items &amp; BOM</a>
        </nav>
      </header>

      @if (notify.toasts().length) {
        <div class="notices">
          @for (t of notify.toasts(); track t.id) {
            <div class="notice" [class.error]="t.kind === 'error'" role="status">
              <span>{{ t.text }}</span>
              <button type="button" class="link-btn" (click)="notify.dismiss(t.id)">dismiss</button>
            </div>
          }
        </div>
      }

      <main>
        <router-outlet />
      </main>
    </div>
  `,
})
export class AppComponent {
  readonly notify = inject(NotificationService);
}
