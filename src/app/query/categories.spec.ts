import { describe, expect, it } from 'vitest';
import { HEALTH_PICKS, HOST_PICKS, canShow, categoryOf, needsMachine, pickTitle } from './categories';

describe('categories', () => {
  it('sorts metrics by the start of their name', () => {
    expect(categoryOf('node_cpu_seconds_total')).toBe('host');
    expect(categoryOf('http_server_request_duration_seconds')).toBe('api');
    expect(categoryOf('dotnet_gc_collections_total')).toBe('api');
    expect(categoryOf('up')).toBe('health');
    expect(categoryOf('uptime_seconds')).toBeUndefined(); 
    expect(categoryOf('orders_total')).toBeUndefined();
  });

  it('only offers picks Prometheus has the metrics for', () => {
    const http = new Set(['http_server_request_duration_seconds', 'up']);
    expect(HEALTH_PICKS.filter((p) => canShow(p, http)).map(pickTitle)).toEqual([
      'Is it up?',
      'Error rate %',
      'Response time',
    ]);
    expect(HOST_PICKS.some((p) => canShow(p, http))).toBe(false);
  });

  it('asks for a machine only for machine charts', () => {
    expect(needsMachine({ recipe: 'is-up' })).toBe(false);
    expect(needsMachine({ recipe: 'cpu-used' })).toBe(true);
    expect(needsMachine(HEALTH_PICKS[1])).toBe(false);
  });
});
