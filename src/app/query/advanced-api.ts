import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ChartSeries } from '../chart/chart-series';
import { AdvancedQuery, MetricInfo } from './advanced-query';
import { apiRequest, postJson, tidySeries } from './api-request';
import { RecipeQuery } from './recipes';

export interface AdvancedResponse {
  promql: string;
  series: ChartSeries[];
  truncated: boolean;
}

@Injectable({ providedIn: 'root' })
export class AdvancedApi {
  metrics(): Observable<MetricInfo[]> {
    return apiRequest('/api/metrics');
  }

  details(metric: string): Observable<Record<string, string[]>> {
    return apiRequest(`/api/metrics/${encodeURIComponent(metric)}/details`);
  }

  run(q: AdvancedQuery): Observable<AdvancedResponse> {
    return apiRequest<AdvancedResponse>('/api/advanced-query', postJson(q), (b) =>
      tidySeries(b.series),
    );
  }

  runRecipe(q: RecipeQuery): Observable<AdvancedResponse> {
    return apiRequest<AdvancedResponse>('/api/recipe-query', postJson(q), (b) =>
      tidySeries(b.series),
    );
  }
}
