import { describe, expect, it, vi } from 'vitest';
import { kindOf, listMetrics, metricDetails } from './metrics-catalog';

const json = (data: unknown) => new Response(JSON.stringify({ status: 'success', data }));
const metadata = {
  up: [{ type: 'gauge', help: 'h' }],
  x: [{ type: 'histogram', help: '' }],
  orders_total: [{ type: 'counter', help: 'Orders' }],
  s: [{ type: 'summary', help: '' }],
};
const names = ['up', 'x_bucket', 'x_sum', 'x_count', 'orders_total', 's', 'mystery'];

function fake(labels: Record<string, string[]> = {}, md: unknown = metadata, nm: string[] = names) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('/api/v1/metadata')) return json(md);
    if (u.includes('/api/v1/label/__name__/values')) return json(nm);
    if (u.includes('/api/v1/labels')) return json(['__name__', ...Object.keys(labels)]);
    const one = /\/api\/v1\/label\/([^/]+)\/values/.exec(u);
    if (one) return json(labels[decodeURIComponent(one[1])] ?? []);
    throw new Error(`unexpected ${u}`);
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}
const asked = (f: ReturnType<typeof fake>) =>
  f.mock.calls.map((c) => decodeURIComponent(String(c[0])));

describe('kindOf', () => {
  it.each([
    ['counter', 'counter'],
    ['histogram', 'histogram'],
    ['gauge', 'gauge'],
    ['untyped', 'gauge'],
    ['unknown', 'gauge'],
    [undefined, 'gauge'],
    ['summary', undefined],
  ])('%s -> %s', (type, kind) => expect(kindOf(type)).toBe(kind));
});

describe('listMetrics', () => {
  it('lists each metric once, sorted, hiding histogram parts and summaries', async () => {
    const r = await listMetrics(fake(), 'http://p');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([
      { name: 'mystery', kind: 'gauge', help: '' },
      { name: 'orders_total', kind: 'counter', help: 'Orders' },
      { name: 'up', kind: 'gauge', help: 'h' },
      { name: 'x', kind: 'histogram', help: '' },
    ]);
  });

  it('finds counters Prometheus files without `_total`, and hides the `_created` noise', async () => {
    const md = {
      orders: [{ type: 'counter', help: 'Orders made' }],
      x: [{ type: 'histogram', help: '' }],
    };
    const nm = ['orders_total', 'orders_created', 'x_bucket', 'x_created', 'x_sum', 'x_count'];
    const r = await listMetrics(fake({}, md, nm), 'http://p');
    expect(r.body).toEqual([
      { name: 'orders_total', kind: 'counter', help: 'Orders made' },
      { name: 'x', kind: 'histogram', help: '' },
    ]);
  });

  it('only lists things that really have data (no `target` next to `target_info`, no ghosts)', async () => {
    const md = {
      target: [{ type: 'info', help: '' }],
      ghost: [{ type: 'counter', help: '' }],
      up: [{ type: 'gauge', help: '' }],
    };
    const r = await listMetrics(fake({}, md, ['target_info', 'up']), 'http://p');
    expect(r.body).toEqual([
      { name: 'target_info', kind: 'gauge', help: '' },
      { name: 'up', kind: 'gauge', help: '' },
    ]);
  });

  it('answers 502 when Prometheus is unreachable', async () => {
    const down = vi.fn().mockRejectedValue(new Error('down')) as unknown as typeof fetch;
    const r = await listMetrics(down, 'http://p');
    expect(r).toEqual({
      status: 502,
      body: { error: "Can't reach Prometheus right now. Is it running?" },
    });
  });

  it('answers 502 when Prometheus replies with an error', async () => {
    const bad = vi
      .fn()
      .mockResolvedValue(new Response('no', { status: 500 })) as unknown as typeof fetch;
    expect((await listMetrics(bad, 'http://p')).status).toBe(502);
  });
});

describe('metricDetails', () => {
  it('rejects a bad name without calling Prometheus', async () => {
    const f = fake();
    const r = await metricDetails('bad name{', f, 'http://p');
    expect(r.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it('collects every detail with its values, leaving out the name', async () => {
    const f = fake({ job: ['b', 'a'], instance: ['i1'] });
    const r = await metricDetails('up', f, 'http://p');
    expect(r.body).toEqual({ job: ['a', 'b'], instance: ['i1'] });
    expect(asked(f).some((u) => u.includes('/api/v1/labels') && u.includes('match[]=up'))).toBe(
      true,
    );
  });

  it('asks about the bucket series for a measures-sizes-or-times metric and hides `le`', async () => {
    const f = fake({ le: ['0.5'], job: ['a'] });
    const r = await metricDetails('x', f, 'http://p');
    expect(r.body).toEqual({ job: ['a'] });
    expect(asked(f).some((u) => u.includes('match[]=x_bucket'))).toBe(true);
  });

  it('keeps at most 100 values per detail', async () => {
    const many = Array.from({ length: 150 }, (_, i) => `i${i}`);
    const r = await metricDetails('up', fake({ instance: many }), 'http://p');
    expect((r.body as Record<string, string[]>)['instance']).toHaveLength(100);
  });

  it('never offers a value the query would reject (over 100 characters)', async () => {
    const r = await metricDetails('up', fake({ message: ['ok', 'x'.repeat(101)] }), 'http://p');
    expect(r.body).toEqual({ message: ['ok'] });
  });

  it('skips details whose names are not plain names (e.g. with dots)', async () => {
    const f = fake({ 'service.name': ['a'], job: ['a'] });
    const r = await metricDetails('up', f, 'http://p');
    expect(r.body).toEqual({ job: ['a'] });
  });
});
