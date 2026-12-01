import { ChartQuery } from './chart-query';
import { COUNT } from './compile';
import { RECIPES } from './recipes';

export type CategoryId = 'health' | 'host' | 'api';

export interface Category {
  id: CategoryId;
  title: string;
  blurb: string;
  names: string[];
}

export const CATEGORIES: Category[] = [
  {
    id: 'health',
    title: 'Health',
    blurb: 'Is everything up and answering?',
    names: ['up', 'scrape_'],
  },
  {
    id: 'host',
    title: 'Host',
    blurb: 'The machines: CPU, memory, disk.',
    names: ['node_', 'windows_', 'machine_'],
  },
  {
    id: 'api',
    title: 'API',
    blurb: 'Requests, errors and speed of your services.',
    names: [
      'http_',
      'process_',
      'dotnet_',
      'aspnetcore_',
      'kestrel_',
      'jvm_',
      'go_',
      'nodejs_',
      'python_',
    ],
  },
];

const matches = (name: string, n: string) => (n.endsWith('_') ? name.startsWith(n) : name === n);

export const categoryOf = (name: string): CategoryId | undefined =>
  CATEGORIES.find((c) => c.names.some((n) => matches(name, n)))?.id;

export type Pick = { title: string; query: ChartQuery } | { recipe: string };

export const pickTitle = (p: Pick) =>
  'query' in p ? p.title : (RECIPES.find((r) => r.id === p.recipe)?.title ?? p.recipe);

export const HEALTH_PICKS: Pick[] = [
  { recipe: 'is-up' },
  {
    title: 'Error rate %',
    query: { metric: 'errorRate', filters: [], look: 'number', rangeMinutes: 5 },
  },
  {
    title: 'Response time',
    query: { metric: 'responseTime', percentile: 95, filters: [], look: 'line', rangeMinutes: 60 },
  },
  { recipe: 'cpu-used' },
  { recipe: 'memory-used' },
];

export const HOST_PICKS: Pick[] = RECIPES.filter((r) => !r.allTargets).map((r) => ({
  recipe: r.id,
}));

export const REQUEST_METRIC = COUNT.replace(/_count$/, '');

export function canShow(p: Pick, have: Set<string>): boolean {
  if ('query' in p) return have.has(REQUEST_METRIC);
  const r = RECIPES.find((x) => x.id === p.recipe);
  return !!r && r.needs.every((n) => have.has(n));
}

export const needsMachine = (p: Pick) =>
  'recipe' in p && !RECIPES.find((r) => r.id === p.recipe)?.allTargets;
