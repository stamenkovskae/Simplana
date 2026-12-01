import { AdvancedQuery, How } from './advanced-query';
import { escape } from './compile';

const GAUGE_FN: Partial<Record<How, string>> = {
  now: 'sum',
  average: 'avg',
  highest: 'max',
  lowest: 'min',
};
const QUANTILE: Partial<Record<How, number>> = { typical: 0.5, slow5: 0.95, slow1: 0.99 };

export function compileAdvanced(q: AdvancedQuery): string {
  const by = (extra: string[] = []) => {
    const labels = [...extra, ...(q.splitBy ? [q.splitBy] : [])];
    return labels.length ? ` by (${labels.join(', ')})` : '';
  };
  const sel = (name: string) => {
    const m = q.filters.map((f) => `${f.detail}="${escape(f.value)}"`);
    return m.length ? `${name}{${m.join(',')}}` : name;
  };

  if (q.how === 'perSecond') return `sum${by()} (rate(${sel(q.metric)}[5m]))`;
  if (q.how === 'added') return `sum${by()} (increase(${sel(q.metric)}[5m]))`;
  const quantile = QUANTILE[q.how];
  if (quantile !== undefined)
    return `histogram_quantile(${quantile}, sum${by(['le'])} (rate(${sel(`${q.metric}_bucket`)}[5m])))`;
  return `${GAUGE_FN[q.how]}${by()} (${sel(q.metric)})`;
}
