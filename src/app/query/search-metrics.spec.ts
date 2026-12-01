import { describe, expect, it } from 'vitest';
import { MetricInfo } from './advanced-query';
import { searchMetrics } from './search-metrics';

const m = (name: string, help = ''): MetricInfo => ({ name, kind: 'gauge', help });
const LIST = [
  m('node_cpu_seconds_total', 'Seconds the CPUs spent in each mode.'),
  m('node_memory_MemTotal_bytes', 'Memory information field MemTotal_bytes.'),
  m('process_resident_memory_bytes', 'Resident memory size in bytes.'),
  m('go_memstats_alloc_bytes', 'Number of bytes allocated and still in use.'),
];

const names = (term: string) => searchMetrics(LIST, term).map((x) => x.name);

describe('searchMetrics', () => {
  it('returns everything for an empty search', () => {
    expect(names('  ')).toHaveLength(4);
  });

  it('matches words in any order, not only the exact phrase', () => {
    expect(names('bytes memory')).toEqual([
      'node_memory_MemTotal_bytes',
      'process_resident_memory_bytes',
    ]);
  });

  it('finds a metric from words that are only in its description', () => {
    expect(names('allocated use')).toEqual(['go_memstats_alloc_bytes']);
  });

  it('treats underscores and capitals as word breaks', () => {
    expect(names('memtotal')).toEqual(['node_memory_MemTotal_bytes']);
    expect(names('node_memory')).toEqual(['node_memory_MemTotal_bytes']);
  });

  it('every word must match', () => {
    expect(names('memory cpu')).toEqual([]);
  });

  it('ranks name matches above description-only matches', () => {
    const out = searchMetrics(
      [m('a_thing', 'about memory'), m('memory_thing', 'other')],
      'memory',
    ).map((x) => x.name);
    expect(out).toEqual(['memory_thing', 'a_thing']);
  });
});
