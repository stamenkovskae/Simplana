import { describe, expect, it } from 'vitest';
import { GROUPS, label, withServices } from './blocks';

const filterBlocks = (services: string[]) =>
  withServices(GROUPS, services)
    .find((g) => g.kind === 'filter')!
    .blocks.map(label);

describe('withServices', () => {
  it('lists services found in Prometheus, ahead of the fixed filters', () => {
    expect(filterBlocks(['shop-api', 'billing'])).toEqual(
      expect.arrayContaining(['shop-api', 'billing', 'GET', 'POST']),
    );
    expect(filterBlocks(['shop-api'])[0]).toBe('shop-api');
  });

  it('has no service names of its own', () => {
    expect(filterBlocks([])).toEqual(['GET', 'POST', 'failures (5xx)', 'not found (404)']);
  });
});
