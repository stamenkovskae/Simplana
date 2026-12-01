import { describe, expect, it, vi } from 'vitest';
import { compileAdvanced } from '../app/query/compile-advanced';
import { runAdvancedQuery, validateAdvanced } from './advanced-proxy';

const ok = { metric: 'process_memory_usage_bytes', how: 'highest', filters: [], look: 'line', rangeMinutes: 60 };

describe('validateAdvanced', () => {
  it('accepts a valid query and keeps only known fields', () =>
    expect(validateAdvanced({ ...ok, extra: 1 }, 'gauge')).toEqual(ok));

  it.each([
    ['a bad metric name', { ...ok, metric: 'up{job="x"}' }, 'gauge'],
    ['a way that does not fit the kind', { ...ok, how: 'perSecond' }, 'gauge'],
    ['an unknown way', { ...ok, how: 'nope' }, 'gauge'],
    ['a bad look', { ...ok, look: 'pie' }, 'gauge'],
    ['too short a range', { ...ok, rangeMinutes: 4 }, 'gauge'],
    ['too long a range', { ...ok, rangeMinutes: 1441 }, 'gauge'],
    ['a bad split name', { ...ok, splitBy: 'a b' }, 'gauge'],
    ['splitting a histogram by le', { ...ok, how: 'typical', splitBy: 'le' }, 'histogram'],
    ['filtering a histogram on le', { ...ok, how: 'typical', filters: [{ detail: 'le', value: '1' }] }, 'histogram'],
    ['filtering on the metric name', { ...ok, filters: [{ detail: '__name__', value: 'up' }] }, 'gauge'],
    ['a too-long filter value', { ...ok, filters: [{ detail: 'job', value: 'x'.repeat(101) }] }, 'gauge'],
    ['too many filters', { ...ok, filters: Array.from({ length: 21 }, () => ({ detail: 'job', value: 'a' })) }, 'gauge'],
    ['not an object', 'nope', 'gauge'],
  ] as const)('rejects %s', (_why, bad, kind) =>
    expect(typeof validateAdvanced(bad, kind)).toBe('string'));
});

const prom = (result: unknown[]) => new Response(JSON.stringify({ status: 'success', data: { result } }));
const meta = { process_memory_usage_bytes: [{ type: 'gauge', help: '' }] };
function fake(result: unknown[] = []) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('/api/v1/metadata')) return new Response(JSON.stringify({ data: meta }));
    if (u.includes('/api/v1/label/__name__/values'))
      return new Response(JSON.stringify({ data: ['process_memory_usage_bytes'] }));
    if (u.includes('/api/v1/query_range')) return prom(result);
    throw new Error(`unexpected ${u}`);
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}
const NOW = 1_000_000_000;
const row = (job: string) => ({ metric: { job }, values: [[1, '2'], [2, 'NaN']] });

describe('runAdvancedQuery', () => {
  it('rejects a bad body before calling Prometheus', async () => {
    const f = fake();
    expect((await runAdvancedQuery({ metric: 'a b' }, f, NOW)).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it('answers 404 for a metric Prometheus does not have', async () => {
    const r = await runAdvancedQuery({ ...ok, metric: 'nope_total' }, fake(), NOW);
    expect(r.status).toBe(404);
  });

  it('answers 400 when the way does not fit the metric (kind comes from the server)', async () => {
    expect((await runAdvancedQuery({ ...ok, how: 'perSecond' }, fake(), NOW)).status).toBe(400);
  });

  it('compiles, queries a range, and maps series', async () => {
    const f = fake([row('a')]);
    const r = await runAdvancedQuery({ ...ok, splitBy: 'job' }, f, NOW, 'http://p');
    expect(r.status).toBe(200);
    const body = r.body as { promql: string; series: { label: string; points: { t: number; v: number }[] }[]; truncated: boolean };
    expect(body.promql).toBe(compileAdvanced({ ...ok, splitBy: 'job' } as never));
    expect(body.series[0].label).toBe('a');
    expect(body.series[0].points[0]).toEqual({ t: 1000, v: 2 });
    expect(body.series[0].points[1].v).toBeNaN();
    expect(body.truncated).toBe(false);
    const url = String(f.mock.calls.find((c) => String(c[0]).includes('query_range'))![0]);
    expect(url).toContain(`end=${Math.floor(NOW / 1000)}`);
    expect(url).toContain(`start=${Math.floor(NOW / 1000) - 3600}`);
  });

  it('labels an unsplit series with the metric name', async () => {
    const r = await runAdvancedQuery(ok, fake([{ metric: {}, values: [[1, '1']] }]), NOW);
    expect((r.body as { series: { label: string }[] }).series[0].label).toBe(ok.metric);
  });

  it('keeps the first 20 series and says it cut the rest', async () => {
    const r = await runAdvancedQuery({ ...ok, splitBy: 'job' }, fake(Array.from({ length: 25 }, (_, i) => row(`j${i}`))), NOW);
    const body = r.body as { series: unknown[]; truncated: boolean };
    expect(body.series).toHaveLength(20);
    expect(body.truncated).toBe(true);
  });

  it('answers 502 when Prometheus is unreachable', async () => {
    const down = vi.fn().mockRejectedValue(new Error('down')) as unknown as typeof fetch;
    expect((await runAdvancedQuery(ok, down, NOW)).status).toBe(502);
  });
});
