import { AdvancedQuery, How } from './advanced-query';

const HOW: Record<How, string> = {
  perSecond: 'per second',
  added: 'added in the last 5 minutes',
  now: 'right now',
  average: 'average',
  highest: 'highest',
  lowest: 'lowest',
  typical: 'typical value',
  slow5: 'slowest 5%',
  slow1: 'slowest 1%',
};

export function describeAdvanced(q: AdvancedQuery): string {
  const parts = [q.metric, HOW[q.how]];
  for (const f of q.filters) parts.push(`only ${f.detail} ${f.value}`);
  if (q.splitBy) parts.push(`split by ${q.splitBy}`);
  return parts.join(', ');
}
