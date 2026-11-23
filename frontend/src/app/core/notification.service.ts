import { Injectable, signal } from '@angular/core';

export interface Toast { id: number; kind: 'ok' | 'error'; text: string; }

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private next = 1;
  readonly toasts = signal<Toast[]>([]);

  ok(text: string) { this.push('ok', text); }
  error(text: string) { this.push('error', text); }

  dismiss(id: number) { this.toasts.update(t => t.filter(x => x.id !== id)); }

  private push(kind: Toast['kind'], text: string) {
    const id = this.next++;
    this.toasts.update(t => [...t, { id, kind, text }]);
    setTimeout(() => this.dismiss(id), 5000);
  }
}
