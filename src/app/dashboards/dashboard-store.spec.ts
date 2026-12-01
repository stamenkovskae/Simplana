import { stubLocalStorage } from './fake-storage';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AdvancedQuery, isAdvanced } from '../query/advanced-query';
import { ChartQuery } from '../query/chart-query';
import { DashboardStore, STORAGE_KEY } from './dashboard-store';

const q: ChartQuery = {
  metric: 'requests',
  speed: 'second',
  filters: [],
  look: 'line',
  rangeMinutes: 30,
};
const make = (platform = 'browser') => {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: platform }] });
  return TestBed.inject(DashboardStore);
};

describe('DashboardStore', () => {
  beforeEach(stubLocalStorage);

  it('saves to a new dashboard, then to an existing one, and persists', () => {
    const s = make();
    expect(s.save('A', q, { name: 'Ops' })).toBe('Ops');
    const id = s.dashboards()[0].id;
    expect(s.save('B', q, { id })).toBe('Ops');
    expect(s.dashboards()[0].charts.map((c) => c.title)).toEqual(['A', 'B']);
    expect(make().dashboards()[0].charts).toHaveLength(2); // reloaded from storage
  });

  it('keeps ready-made charts across a reload, and drops ones for charts that no longer exist', () => {
    const s = make();
    const cpu = { recipe: 'cpu-used', instance: 'web-1', look: 'line' as const, rangeMinutes: 60 };
    s.save('CPU', cpu, { name: 'Ops' });
    s.save('Gone', { ...cpu, recipe: 'nope' }, { id: s.dashboards()[0].id });
    expect(make().dashboards()[0].charts.map((c) => c.query)).toEqual([cpu]);
  });

  it('deletes charts and dashboards', () => {
    const s = make();
    s.save('A', q, { name: 'Ops' });
    const d = s.dashboards()[0];
    s.deleteChart(d.id, d.charts[0].id);
    expect(s.dashboards()[0].charts).toHaveLength(0);
    s.deleteDashboard(d.id);
    expect(s.dashboards()).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('[]');
  });

  it('resets on corrupt JSON and wrong shapes without throwing', () => {
    localStorage.setItem(STORAGE_KEY, '{nope');
    expect(make().dashboards()).toEqual([]);
    localStorage.setItem(STORAGE_KEY, '{"a":1}');
    expect(make().dashboards()).toEqual([]);
  });

  it('drops saved charts that lack a metric', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          id: 'd',
          name: 'D',
          charts: [
            { id: 'x', title: 't', query: { look: 'line' } },
            { id: 'y', title: 't', query: q },
          ],
        },
      ]),
    );
    expect(
      make()
        .dashboards()[0]
        .charts.map((c) => c.id),
    ).toEqual(['y']);
  });

  it('is a no-op on the server', () => {
    const spy = vi.spyOn(localStorage, 'getItem');
    const s = make('server');
    s.save('A', q, { name: 'Ops' });
    expect(spy).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    spy.mockRestore();
  });

  describe('Advanced charts', () => {
    const adv: AdvancedQuery = {
      metric: 'process_memory_usage_bytes',
      how: 'highest',
      filters: [{ detail: 'job', value: 'orders-api' }],
      splitBy: 'instance',
      look: 'area',
      rangeMinutes: 60,
    };
    const chart = (query: unknown) => ({ id: 'c1', title: 'T', query });
    const store = (charts: unknown[]) => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([{ id: 'd1', name: 'Ops', charts }]));
      return make().dashboards()[0].charts;
    };

    it('saves an Advanced chart and loads it back unchanged', () => {
      make().save('Memory', adv, { name: 'Ops' });
      const [saved] = make().dashboards()[0].charts;
      expect(saved.query).toEqual(adv);
      expect(isAdvanced(saved.query)).toBe(true);
    });

    it('keeps a Simple chart and an Advanced chart side by side', () => {
      const s = make();
      s.save('Traffic', q, { name: 'Ops' });
      s.save('Memory', adv, { id: s.dashboards()[0].id });
      const kinds = make()
        .dashboards()[0]
        .charts.map((c) => isAdvanced(c.query));
      expect(kinds).toEqual([false, true]);
    });

    it('saving the same Advanced chart twice makes two charts', () => {
      const s = make();
      s.save('Memory', adv, { name: 'Ops' });
      s.save('Memory', adv, { id: s.dashboards()[0].id });
      expect(s.dashboards()[0].charts).toHaveLength(2);
    });

    it('still loads a Simple chart saved before Advanced existed (no filters field)', () => {
      const old: Partial<ChartQuery> = { ...q };
      delete old.filters;
      const [loaded] = store([chart(old)]);
      expect(loaded.query).toEqual({ ...old, filters: [] });
      expect(isAdvanced(loaded.query)).toBe(false);
    });

    it.each([
      ['an unknown way of showing', { ...adv, how: 'bogus' }],
      ['filters that are not a list', { ...adv, filters: 'x' }],
    ])('drops a stored chart with %s, keeping its neighbours', (_why, bad) => {
      const loaded = store([chart(bad), { ...chart(adv), id: 'c2' }]);
      expect(loaded.map((c) => c.id)).toEqual(['c2']);
    });
  });
});
