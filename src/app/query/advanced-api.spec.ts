import { lastValueFrom } from 'rxjs';
import { vi } from 'vitest';
import { AdvancedQuery } from './advanced-query';
import { AdvancedApi } from './advanced-api';

const q: AdvancedQuery = { metric: 'up', how: 'now', filters: [], look: 'line', rangeMinutes: 30 };
const reply = (status: number, body: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe('AdvancedApi', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the metric list', async () => {
    const list = [{ name: 'up', kind: 'gauge', help: '' }];
    const spy = reply(200, list);
    expect(await lastValueFrom(new AdvancedApi().metrics())).toEqual(list);
    expect(spy.mock.calls[0][0]).toBe('/api/metrics');
  });

  it('loads the details of one metric, encoding its name', async () => {
    const spy = reply(200, { job: ['a'] });
    expect(await lastValueFrom(new AdvancedApi().details('a:b'))).toEqual({ job: ['a'] });
    expect(spy.mock.calls[0][0]).toBe('/api/metrics/a%3Ab/details');
  });

  it('posts the query; null gaps become NaN and trailing gaps are dropped', async () => {
    const spy = reply(200, {
      promql: 'p',
      truncated: false,
      series: [{ label: 'a', points: [{ t: 1, v: 1 }, { t: 2, v: null }, { t: 3, v: 3 }, { t: 4, v: null }] }],
    });
    const r = await lastValueFrom(new AdvancedApi().run(q));
    expect(spy.mock.calls[0][0]).toBe('/api/advanced-query');
    expect(JSON.parse(spy.mock.calls[0][1]!.body as string)).toEqual(q);
    expect(r.series[0].points.map((p) => p.v)).toEqual([1, NaN, 3]);
    expect(r.truncated).toBe(false);
  });

  it('turns server errors into their message', async () => {
    reply(404, { error: 'Prometheus has no metric called x.' });
    await expect(lastValueFrom(new AdvancedApi().run(q))).rejects.toThrow('no metric called x');
  });

  it("says so when the Simplana server can't be reached", async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('failed'));
    await expect(lastValueFrom(new AdvancedApi().metrics())).rejects.toThrow(
      "Can't reach the Simplana server.",
    );
  });

  it('unsubscribing aborts the request', () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>(() => undefined));
    new AdvancedApi().metrics().subscribe().unsubscribe();
    expect((spy.mock.calls[0][1]!.signal as AbortSignal).aborted).toBe(true);
  });
});
