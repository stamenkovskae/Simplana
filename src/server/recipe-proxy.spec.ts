import { describe, expect, it, vi } from 'vitest';
import { runRecipeQuery } from './recipe-proxy';

const good = { recipe: 'memory-used', instance: 'web-1', look: 'line', rangeMinutes: 60 };
const prom = (values: [number, string][]) =>
  vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: { result: [{ metric: { instance: 'web-1' }, values }] } }),
  });

describe('runRecipeQuery', () => {
  it('rejects bad input without calling Prometheus', async () => {
    const f = vi.fn();
    for (const bad of [
      null,
      { ...good, recipe: 'nope' },
      { ...good, instance: '' },
      { ...good, instance: 'x'.repeat(101) },
      { ...good, look: 'pie' },
      { ...good, rangeMinutes: 1 },
    ]) {
      expect((await runRecipeQuery(bad, f as never)).status).toBe(400);
    }
    expect(f).not.toHaveBeenCalled();
  });

  it('"Is it up?" takes no machine and names each line after what it watches', async () => {
    const f = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { result: [{ metric: { job: 'api', instance: 'web-1:80' }, values: [[1000, '1']] }] },
      }),
    });
    const r = await runRecipeQuery({ ...good, recipe: 'is-up', instance: '' }, f as never);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ series: [{ label: 'api · web-1:80' }] });
  });

  it('asks Prometheus for the recipe for that machine and returns one line named after the chart', async () => {
    const f = prom([
      [1000, '37.5'],
      [1060, 'NaN'],
    ]);
    const r = await runRecipeQuery(good, f as never, 2_000_000, 'http://p:9090');
    expect(r.status).toBe(200);
    const url = new URL(f.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('http://p:9090/api/v1/query_range');
    expect(url.searchParams.get('query')).toContain(
      'node_memory_MemAvailable_bytes{instance="web-1"}',
    );
    expect(r.body).toMatchObject({
      series: [{ label: 'Memory used', points: [{ t: 1_000_000, v: 37.5 }, { t: 1_060_000 }] }],
    });
  });

  it('says so when Prometheus cannot be reached', async () => {
    const r = await runRecipeQuery(good, vi.fn().mockRejectedValue(new Error('x')) as never);
    expect(r.status).toBe(502);
  });
});
