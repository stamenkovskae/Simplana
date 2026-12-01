import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ChartSeries } from '../chart/chart-series';
import { apiRequest, postJson, tidySeries } from './api-request';
import { ChartQuery } from './chart-query';

export interface QueryResponse {
  promql: string;
  series: ChartSeries[];
}

@Injectable({ providedIn: 'root' })
export class QueryApi {
  run(q: ChartQuery): Observable<QueryResponse> {
    return apiRequest<QueryResponse>('/api/query', postJson(q), (b) => tidySeries(b.series));
  }
}
