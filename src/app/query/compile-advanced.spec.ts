import { describe, expect, it } from 'vitest';
import { AdvancedQuery, How } from './advanced-query';
import { compileAdvanced } from './compile-advanced';
import { describeAdvanced } from './describe-advanced';

const q = (metric: string, how: How, extra: Partial<AdvancedQuery> = {}): AdvancedQuery => ({
  metric,
  how,
  filters: [],
  look: 'line',
  rangeMinutes: 60,
  ...extra,
});

describe('compileAdvanced', () => {
  it('keeps-counting-up metric, per second', () =>
    expect(compileAdvanced(q('orders_created_total', 'perSecond'))).toBe(
      'sum (rate(orders_created_total[5m]))',
    ));

  it('keeps-counting-up metric, added, split by a detail', () =>
    expect(compileAdvanced(q('orders_created_total', 'added', { splitBy: 'job' }))).toBe(
      'sum by (job) (increase(orders_created_total[5m]))',
    ));

  it.each([
    ['now', 'sum'],
    ['average', 'avg'],
    ['highest', 'max'],
    ['lowest', 'min'],
  ] as const)('goes-up-and-down metric, %s', (how, fn) =>
    expect(compileAdvanced(q('process_memory_usage_bytes', how))).toBe(
      `${fn} (process_memory_usage_bytes)`,
    ));

  it('narrows down by a detail', () =>
    expect(
      compileAdvanced(
        q('process_memory_usage_bytes', 'now', { filters: [{ detail: 'job', value: 'Orders.Api' }] }),
      ),
    ).toBe('sum (process_memory_usage_bytes{job="Orders.Api"})'));

  it.each([
    ['typical', '0.5'],
    ['slow5', '0.95'],
    ['slow1', '0.99'],
  ] as const)('measures-sizes-or-times metric, %s', (how, p) =>
    expect(compileAdvanced(q('x', how))).toBe(
      `histogram_quantile(${p}, sum by (le) (rate(x_bucket[5m])))`,
    ));

  it('measures-sizes-or-times metric split by a detail keeps `le`', () =>
    expect(compileAdvanced(q('x', 'slow5', { splitBy: 'job' }))).toBe(
      'histogram_quantile(0.95, sum by (le, job) (rate(x_bucket[5m])))',
    ));

  it('escapes quotes and backslashes in filter values', () =>
    expect(
      compileAdvanced(q('up', 'now', { filters: [{ detail: 'd', value: 'a"b\\c' }] })),
    ).toBe('sum (up{d="a\\"b\\\\c"})'));
});

describe('describeAdvanced', () => {
  const s = describeAdvanced(
    q('process_memory_usage_bytes', 'highest', {
      splitBy: 'job',
      filters: [{ detail: 'instance', value: 'a' }],
    }),
  );
  it('uses plain words with metric, how, filter and split', () => {
    expect(s).toContain('process_memory_usage_bytes');
    expect(s.toLowerCase()).toContain('highest');
    expect(s).toContain('only instance a');
    expect(s).toContain('split by job');
  });
  it('never uses jargon', () => expect(s).not.toMatch(/gauge|counter|histogram|rate\(|label/i));
});
