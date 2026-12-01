import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Subscription } from 'rxjs';
import { apiRequest } from '../../query/api-request';

type Status = { kind: 'ok' | 'error' | 'saving'; text: string } | null;

@Component({
  selector: 'app-datasource',
  styleUrl: './datasource.component.css',
  templateUrl: './datasource.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DatasourceComponent {
  protected readonly url = signal('');
  protected readonly status = signal<Status>(null);
  private req?: Subscription;

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      this.req = apiRequest<{ url: string }>('/api/datasource').subscribe({
        next: (b) => this.url.set(b.url),
        error: (e: Error) => this.status.set({ kind: 'error', text: e.message }),
      });
    }
    inject(DestroyRef).onDestroy(() => this.req?.unsubscribe());
  }

  protected save(event: Event) {
    event.preventDefault();
    this.status.set({ kind: 'saving', text: 'Checking that Prometheus answers…' });
    this.req?.unsubscribe();
    this.req = apiRequest<{ url: string; version: string }>('/api/datasource', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: this.url() }),
    }).subscribe({
      next: (b) => {
        this.url.set(b.url);
        this.status.set({ kind: 'ok', text: `Saved. Prometheus is answering.` });
      },
      error: (e: Error) => this.status.set({ kind: 'error', text: e.message }),
    });
  }
}
