import { Observable } from 'rxjs';
import { ChartSeries } from '../chart/chart-series';

export function apiRequest<T>(
  url: string,
  init: RequestInit = {},
  onBody: (body: T) => void = () => undefined,
): Observable<T> {
  return new Observable((sub) => {
    const abort = new AbortController();
    fetch(url, { ...init, signal: abort.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error ?? `The server answered ${res.status}.`);
        onBody(body);
        sub.next(body);
        sub.complete();
      })
      .catch((e) => {
        if (abort.signal.aborted) return;
        sub.error(e instanceof TypeError ? new Error("Can't reach the Simplana server.") : e);
      });
    return () => abort.abort();
  });
}

export const postJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export function tidySeries(series: ChartSeries[]): void {
  for (const s of series) {
    for (const p of s.points) p.v ??= NaN;
    while (s.points.length && Number.isNaN(s.points.at(-1)!.v)) s.points.pop();
  }
}
