import type { Kind, MetricInfo } from '../app/query/advanced-query';

export interface ProxyJson<T> {
  status: number;
  body: T | { error: string };
}

export const NAME_RE = /^[a-zA-Z_:][a-zA-Z0-9_:]*$/;

const MAX_VALUES = 100;
const MAX_VALUE_LENGTH = 100; 
const unavailable = {
  status: 502,
  body: { error: "Can't reach Prometheus right now. Is it running?" },
};

export function kindOf(type: string | undefined): Kind | undefined {
  if (type === 'counter' || type === 'histogram') return type;
  return type === 'summary' ? undefined : 'gauge';
}

type Metadata = Record<string, { type?: string; help?: string }[]>;

function metaFor(name: string, metadata: Metadata) {
  const own = metadata[name]?.[0];
  if (own || !name.endsWith('_total')) return own;
  const counter = metadata[name.slice(0, -'_total'.length)]?.[0];
  return counter?.type === 'counter' ? counter : undefined;
}

async function get<T>(f: typeof fetch, base: string, path: string): Promise<T> {
  const res = await f(`${base}${path}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Prometheus answered ${res.status}`);
  return ((await res.json()) as { data: T }).data;
}

export async function listMetrics(f: typeof fetch, base: string): Promise<ProxyJson<MetricInfo[]>> {
  try {
    const [metadata, names] = await Promise.all([
      get<Metadata>(f, base, '/api/v1/metadata'),
      get<string[]>(f, base, '/api/v1/label/__name__/values'),
    ]);
    const have = new Set(names);
    const parts = new Set<string>();
    const candidates = new Set(have);
    for (const [name, [first]] of Object.entries(metadata)) {
      if (first?.type === 'histogram' || first?.type === 'summary') {
        for (const s of ['_bucket', '_sum', '_count', '_created']) parts.add(name + s);
        if (have.has(`${name}_bucket`)) candidates.add(name);
      } else if (first?.type === 'counter' && have.has(`${name}_total`)) {
        parts.add(`${name}_created`);
      }
    }
    const list: MetricInfo[] = [];
    for (const name of candidates) {
      if (parts.has(name)) continue;
      const meta = metaFor(name, metadata);
      const kind = kindOf(meta?.type);
      if (kind) list.push({ name, kind, help: meta?.help ?? '' });
    }
    return { status: 200, body: list.sort((a, b) => a.name.localeCompare(b.name)) };
  } catch {
    return unavailable;
  }
}

export async function metricDetails(
  name: string,
  f: typeof fetch,
  base: string,
): Promise<ProxyJson<Record<string, string[]>>> {
  if (!NAME_RE.test(name)) return { status: 400, body: { error: 'Unknown metric name.' } };
  try {
    const metadata = await get<Metadata>(f, base, '/api/v1/metadata');
    const histogram = kindOf(metaFor(name, metadata)?.type) === 'histogram';
    const match = new URLSearchParams({ 'match[]': histogram ? `${name}_bucket` : name });
    const hidden = new Set(['__name__', ...(histogram ? ['le'] : [])]);
    const details = (await get<string[]>(f, base, `/api/v1/labels?${match}`)).filter(
      (d) => NAME_RE.test(d) && !hidden.has(d),
    );
    const entries = await Promise.all(
      details.map(async (d) => {
        const path = `/api/v1/label/${encodeURIComponent(d)}/values?${match}`;
        const values = await get<string[]>(f, base, path);
        const usable = values.filter((v) => v.length <= MAX_VALUE_LENGTH);
        return [d, usable.sort().slice(0, MAX_VALUES)] as const;
      }),
    );
    return { status: 200, body: Object.fromEntries(entries.filter(([, v]) => v.length)) };
  } catch {
    return unavailable;
  }
}
