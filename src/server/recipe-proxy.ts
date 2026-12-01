import type { Look } from '../app/query/chart-query';
import { RECIPES, RecipeQuery } from '../app/query/recipes';
import { AdvancedResult, rangeQuery } from './advanced-proxy';

const LOOKS: Look[] = ['line', 'area', 'bars', 'number'];

export function validateRecipe(input: unknown): RecipeQuery | string {
  if (typeof input !== 'object' || input === null) return 'Body must be a JSON object.';
  const b = input as Record<string, unknown>;
  const recipe = RECIPES.find((r) => r.id === b['recipe']);
  if (!recipe) return 'Unknown chart.';
  const instance = b['instance'];
  const min = recipe.allTargets ? 0 : 1;
  if (typeof instance !== 'string' || instance.length < min || instance.length > 100)
    return 'Machine name must be 1-100 characters.';
  if (!LOOKS.includes(b['look'] as Look)) return 'Unknown look.';
  const range = b['rangeMinutes'];
  if (typeof range !== 'number' || !Number.isFinite(range) || range < 5 || range > 1440)
    return 'rangeMinutes must be a number between 5 and 1440.';
  return { recipe: b['recipe'] as string, instance, look: b['look'] as Look, rangeMinutes: range };
}

export async function runRecipeQuery(
  input: unknown,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
  base = 'http://localhost:9090', 
): Promise<AdvancedResult> {
  const q = validateRecipe(input);
  if (typeof q === 'string') return { status: 400, body: { error: q } };
  const recipe = RECIPES.find((r) => r.id === q.recipe)!;
  return rangeQuery(
    recipe.promql(q.instance),
    q.rangeMinutes,
    (r) =>
      recipe.allTargets
        ? [r.metric?.['job'], r.metric?.['instance']].filter(Boolean).join(' · ') || recipe.title
        : recipe.title,
    fetchImpl,
    now,
    base,
  );
}
