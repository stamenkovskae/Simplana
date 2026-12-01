import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ALL_HOWS, AdvancedQuery, isAdvanced } from '../query/advanced-query';
import { ChartQuery } from '../query/chart-query';
import { RECIPES, RecipeQuery, isRecipe } from '../query/recipes';

export type AnyQuery = ChartQuery | AdvancedQuery | RecipeQuery;

export interface SavedChart {
  id: string;
  title: string;
  query: AnyQuery;
}
export interface Dashboard {
  id: string;
  name: string;
  charts: SavedChart[];
}

export const STORAGE_KEY = 'simplana.dashboards.v1';
function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
const uid = () => Math.random().toString(36).slice(2, 10);

function validQuery(q: AnyQuery | undefined): boolean {
  if (!q || typeof q !== 'object') return false;
  if (isRecipe(q)) return RECIPES.some((r) => r.id === q.recipe) && typeof q.instance === 'string';
  return !!q.metric && Array.isArray(q.filters ?? []) && (!isAdvanced(q) || ALL_HOWS.includes(q.how));
}

function parse(raw: string | null): Dashboard[] {
  try {
    const data = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return [];
    return data
      .filter((d) => d && typeof d.id === 'string' && typeof d.name === 'string')
      .map((d) => ({
        id: d.id,
        name: d.name,
        charts: (Array.isArray(d.charts) ? d.charts : [])
          .filter((c: SavedChart) => c && typeof c.id === 'string' && validQuery(c.query))
          .map((c: SavedChart) => ({
            ...c,
            query: isRecipe(c.query) ? c.query : { ...c.query, filters: c.query.filters ?? [] },
          })),
      }));
  } catch {
    return [];
  }
}

@Injectable({ providedIn: 'root' })
export class DashboardStore {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly _dashboards = signal<Dashboard[]>(
    this.browser ? parse(storage()?.getItem(STORAGE_KEY) ?? null) : [],
  );
  readonly dashboards = this._dashboards.asReadonly();

  save(
    title: string,
    query: AnyQuery,
    target: { id: string } | { name: string },
  ): string {
    const chart: SavedChart = { id: uid(), title, query: structuredClone(query) };
    let name = '';
    if ('id' in target) {
      this.update((ds) =>
        ds.map((d) =>
          d.id === target.id ? ((name = d.name), { ...d, charts: [...d.charts, chart] }) : d,
        ),
      );
    } else {
      name = target.name;
      this.update((ds) => [...ds, { id: uid(), name, charts: [chart] }]);
    }
    return name;
  }

  deleteChart(dashboardId: string, chartId: string): void {
    this.update((ds) =>
      ds.map((d) =>
        d.id === dashboardId ? { ...d, charts: d.charts.filter((c) => c.id !== chartId) } : d,
      ),
    );
  }

  deleteDashboard(id: string): void {
    this.update((ds) => ds.filter((d) => d.id !== id));
  }

  private update(fn: (ds: Dashboard[]) => Dashboard[]): void {
    this._dashboards.update(fn);
    if (!this.browser) return;
    try {
      storage()?.setItem(STORAGE_KEY, JSON.stringify(this._dashboards()));
    } catch {
    }
  }
}
