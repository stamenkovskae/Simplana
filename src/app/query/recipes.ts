import { Look } from './chart-query';
import { escape } from './compile';

export interface RecipeQuery {
  recipe: string;
  instance: string;
  look: Look;
  rangeMinutes: number;
}

export interface Recipe {
  id: string;
  title: string;
  blurb: string;
  unit: string;
  needs: string[];
  allTargets?: true;
  promql(instance: string): string;
}

const sel = (instance: string, extra = '') => `{instance="${escape(instance)}"${extra}}`;

export const RECIPES: Recipe[] = [
  {
    id: 'is-up',
    title: 'Is it up?',
    blurb: 'Everything Prometheus watches: 1 means it answered the last check, 0 means it did not.',
    unit: '1 = up, 0 = down',
    needs: ['up'],
    allTargets: true,
    promql: () => 'up',
  },
  {
    id: 'cpu-used',
    title: 'CPU used',
    blurb: 'How busy the processors are, as a share of everything they could do.',
    unit: '%',
    needs: ['node_cpu_seconds_total'],
    promql: (i) => `100 * (1 - avg(rate(node_cpu_seconds_total${sel(i, ',mode="idle"')}[5m])))`,
  },
  {
    id: 'memory-used',
    title: 'Memory used',
    blurb: 'How much of the memory is in use (what programs could not get back if they asked).',
    unit: '%',
    needs: ['node_memory_MemAvailable_bytes', 'node_memory_MemTotal_bytes'],
    promql: (i) =>
      `100 * (1 - node_memory_MemAvailable_bytes${sel(i)} / node_memory_MemTotal_bytes${sel(i)})`,
  },
  {
    id: 'disk-used',
    title: 'Main disk used',
    blurb: 'How full the main disk (the one mounted at "/") is.',
    unit: '%',
    needs: ['node_filesystem_avail_bytes', 'node_filesystem_size_bytes'],
    promql: (i) => {
      const s = sel(i, ',mountpoint="/"');
      return `100 * (1 - max(node_filesystem_avail_bytes${s}) / max(node_filesystem_size_bytes${s}))`;
    },
  },
  {
    id: 'load-per-core',
    title: 'Load per core',
    blurb:
      'How many jobs are waiting for each processor core. Around 1 is full; above 1 means a queue.',
    unit: 'jobs per core',
    needs: ['node_load1', 'node_cpu_seconds_total'],
    promql: (i) => `node_load1${sel(i)} / count(count by (cpu) (node_cpu_seconds_total${sel(i)}))`,
  },
  {
    id: 'uptime',
    title: 'Uptime',
    blurb: 'How long the machine has been running since it last started.',
    unit: 'days',
    needs: ['node_boot_time_seconds'],
    promql: (i) => `(time() - node_boot_time_seconds${sel(i)}) / 86400`,
  },
];

export const isRecipe = (q: object): q is RecipeQuery => 'recipe' in q;

export function recipeTitle(q: RecipeQuery): string {
  const title = RECIPES.find((r) => r.id === q.recipe)?.title ?? q.recipe;
  return q.instance ? `${title} · ${q.instance}` : title;
}

export const MACHINE_METRIC = 'node_boot_time_seconds';
