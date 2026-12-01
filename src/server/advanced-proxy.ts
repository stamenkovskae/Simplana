import { AdvancedQuery, HOW_BY_KIND, How, Kind, MetricInfo } from '../app/query/advanced-query';
import type { Look } from '../app/query/chart-query';
import { compileAdvanced } from '../app/query/compile-advanced';
import type { ChartSeries } from '../app/chart/chart-series';
import { NAME_RE, listMetrics } from './metrics-catalog';

export interface AdvancedResponse {
  promql: string;
  series: ChartSeries[];
  truncated: boolean;
}
export interface AdvancedResult {
  status: number;
  body: AdvancedResponse | { error: string };
}

const LOOKS: Look[] = ['line', 'area', 'bars', 'number'];
const MAX_SERIES = 20;

export function validateAdvanced(input: unknown, kind: Kind): AdvancedQuery | string {
  if (typeof input !== 'object' || input === null) return 'Body must be a JSON object.';
  const b = input as Record<string, unknown>;
  const name = (v: unknown): v is string => typeof v === 'string' && NAME_RE.test(v);

  if (!name(b['metric'])) return 'Unknown metric name.';
  if (!HOW_BY_KIND[kind].includes(b['how'] as How))
    return "That way of showing doesn't fit this metric.";
  if (!LOOKS.includes(b['look'] as Look)) return 'Unknown look.';
  const range = b['rangeMinutes'];
  if (typeof range !== 'number' || !Number.isFinite(range) || range < 5 || range > 1440)
    return 'rangeMinutes must be a number between 5 and 1440.';

  const reserved = new Set(['__name__', ...(kind === 'histogram' ? ['le'] : [])]);
  if (b['splitBy'] !== undefined && (!name(b['splitBy']) || reserved.has(b['splitBy'])))
    return 'Unknown detail to split by.';

  const rawFilters = b['filters'] ?? [];
  if (!Array.isArray(rawFilters) || rawFilters.length > 20) return 'filters must be a short list.';
  const filters: AdvancedQuery['filters'] = [];
  for (const f of rawFilters) {
    if (typeof f !== 'object' || f === null) return 'Invalid filter.';
    const { detail, value } = f as Record<string, unknown>;
    if (!name(detail) || reserved.has(detail)) return 'Unknown detail to narrow down by.';
    if (typeof value !== 'string' || value.length === 0 || value.length > 100)
      return 'Filter values must be 1-100 characters.';
    filters.push({ detail, value });
  }

  return {
    metric: b['metric'],
    how: b['how'] as How,
    filters,
    look: b['look'] as Look,
    rangeMinutes: range,
    ...(b['splitBy'] !== undefined && { splitBy: b['splitBy'] as string }),
  };
}

interface PromMatrix {
  data?: { result?: { metric?: Record<string, string>; values?: [number, string][] }[] };
}

function mapSeries(
  labelOf: (r: { metric?: Record<string, string> }) => string,
  prom: PromMatrix,
): ChartSeries[] {
  return (prom.data?.result ?? []).map((r) => ({
    label: labelOf(r),
    points: (r.values ?? []).map(([sec, val]) => {
      const v = Number(val);
      return { t: sec * 1000, v: Number.isFinite(v) ? v : NaN };
    }),
  }));
}

export async function runAdvancedQuery(
  input: unknown,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
  base = 'http://localhost:9090',
): Promise<AdvancedResult> {
  const name = (input as { metric?: unknown } | null)?.metric;
  if (typeof name !== 'string' || !NAME_RE.test(name))
    return { status: 400, body: { error: 'Unknown metric name.' } };

  const list = await listMetrics(fetchImpl, base);
  if (list.status !== 200) return list as AdvancedResult;
  const metric = (list.body as MetricInfo[]).find((m) => m.name === name);
  if (!metric) return { status: 404, body: { error: `Prometheus has no metric called ${name}.` } };

  const q = validateAdvanced(input, metric.kind);
  if (typeof q === 'string') return { status: 400, body: { error: q } };

  return rangeQuery(
    compileAdvanced(q),
    q.rangeMinutes,
    (r) => (q.splitBy ? (r.metric?.[q.splitBy] ?? '(none)') : q.metric),
    fetchImpl,
    now,
    base,
  );
}

export async function rangeQuery(
  promql: string,
  rangeMinutes: number,
  labelOf: (r: { metric?: Record<string, string> }) => string,
  fetchImpl: typeof fetch,
  now: number,
  base: string,
): Promise<AdvancedResult> {
  const end = Math.floor(now / 1000);
  const params = new URLSearchParams({
    query: promql,
    start: String(end - rangeMinutes * 60),
    end: String(end),
    step: String(Math.max(5, Math.round((rangeMinutes * 60) / 120))),
  });
  try {
    const res = await fetchImpl(`${base}/api/v1/query_range?${params}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Prometheus answered ${res.status}`);
    const all = mapSeries(labelOf, await res.json());
    return {
      status: 200,
      body: { promql, series: all.slice(0, MAX_SERIES), truncated: all.length > MAX_SERIES },
    };
  } catch {
    return {
      status: 502,
      body: { error: "Can't reach Prometheus right now. Is it running?" },
    };
  }
}
