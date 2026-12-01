import { Look } from './chart-query';

export type Kind = 'counter' | 'gauge' | 'histogram';

export type How =
  'perSecond' | 'added' | 'now' | 'average' | 'highest' | 'lowest' | 'typical' | 'slow5' | 'slow1';

export const HOW_BY_KIND: Record<Kind, How[]> = {
  counter: ['perSecond', 'added'],
  gauge: ['now', 'average', 'highest', 'lowest'],
  histogram: ['typical', 'slow5', 'slow1'],
};

export const ALL_HOWS: How[] = Object.values(HOW_BY_KIND).flat();

export interface AdvancedQuery {
  metric: string;
  how: How;
  filters: { detail: string; value: string }[];
  splitBy?: string;
  look: Look;
  rangeMinutes: number; 
}

export interface MetricInfo {
  name: string;
  kind: Kind;
  help: string;
}

export function isAdvanced(q: object): q is AdvancedQuery {
  return 'how' in q;
}
