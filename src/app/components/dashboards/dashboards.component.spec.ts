import { stubLocalStorage } from '../../dashboards/fake-storage';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { DashboardStore } from '../../dashboards/dashboard-store';
import { AdvancedApi, AdvancedResponse } from '../../query/advanced-api';
import { AdvancedQuery } from '../../query/advanced-query';
import { ChartQuery } from '../../query/chart-query';
import { QueryApi, QueryResponse } from '../../query/query-api';
import { DashboardsComponent } from './dashboards.component';

const q: ChartQuery = {
  metric: 'requests',
  speed: 'second',
  filters: [],
  look: 'line',
  rangeMinutes: 30,
};

const adv: AdvancedQuery = {
  metric: 'process_memory_usage_bytes',
  how: 'highest',
  filters: [],
  look: 'line',
  rangeMinutes: 60,
};

describe('DashboardsComponent', () => {
  let run: ReturnType<typeof vi.fn<(q: ChartQuery) => Observable<QueryResponse>>>;
  let advRun: ReturnType<typeof vi.fn<(q: AdvancedQuery) => Observable<AdvancedResponse>>>;
  const setup = () => {
    stubLocalStorage();
    run = vi.fn(() => of({ promql: 'x', series: [{ label: 'a', points: [{ t: 1, v: 1 }] }] }));
    advRun = vi.fn(() =>
      of({ promql: 'y', truncated: false, series: [{ label: 'b', points: [{ t: 1, v: 1 }] }] }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: QueryApi, useValue: { run } },
        { provide: AdvancedApi, useValue: { run: advRun } },
      ],
    });
    const store = TestBed.inject(DashboardStore);
    const f = TestBed.createComponent(DashboardsComponent);
    f.detectChanges();
    return { f, store, el: f.nativeElement as HTMLElement };
  };

  it('teaches the first step and links to the builder when empty', () => {
    const { el } = setup();
    expect(el.textContent).toContain('No dashboards yet');
    expect(el.querySelector('a[href="/builder"]')).toBeTruthy();
  });

  it('renders saved charts live and deletes a chart', () => {
    const { f, store, el } = setup();
    store.save('Req', q, { name: 'Ops' });
    f.detectChanges();
    expect(el.textContent).toContain('Ops');
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ metric: 'requests' }));
    expect(advRun).not.toHaveBeenCalled();
    (el.querySelector('article .ghost') as HTMLButtonElement).click();
    f.detectChanges();
    expect(el.querySelector('article')).toBeNull();
  });

  it('asks before deleting a dashboard', () => {
    const { f, store, el } = setup();
    store.save('Req', q, { name: 'Ops' });
    f.detectChanges();
    const btn = el.querySelector('.dash > header .ghost') as HTMLButtonElement;
    const confirmSpy = vi.spyOn(globalThis, 'confirm').mockReturnValueOnce(false);
    btn.click();
    expect(store.dashboards()).toHaveLength(1);
    confirmSpy.mockReturnValueOnce(true);
    btn.click();
    expect(store.dashboards()).toHaveLength(0);
    confirmSpy.mockRestore();
  });

  it('draws a saved Advanced chart through the Advanced API only', () => {
    const { f, store, el } = setup();
    store.save('Memory', adv, { name: 'Ops' });
    f.detectChanges();
    expect(advRun).toHaveBeenCalledWith(adv);
    expect(run).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  it('shows the error and can try again when a saved metric has disappeared', () => {
    const { f, store, el } = setup();
    advRun.mockReturnValueOnce(throwError(() => new Error('Prometheus has no metric called x.')));
    store.save('Gone', adv, { name: 'Ops' });
    f.detectChanges();
    expect(el.textContent).toContain('Prometheus has no metric called x.');
    (el.querySelector('[role=alert] button') as HTMLButtonElement).click();
    f.detectChanges();
    expect(advRun).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[role=alert]')).toBeNull();
  });
});
