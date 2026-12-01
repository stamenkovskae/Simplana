import { describe, expect, it } from 'vitest';
import { RECIPES } from './recipes';

const by = (id: string) => RECIPES.find((r) => r.id === id)!;

describe('recipes', () => {
  it('builds each chart for the chosen machine', () => {
    expect(by('memory-used').promql('web-1')).toBe(
      '100 * (1 - node_memory_MemAvailable_bytes{instance="web-1"} / node_memory_MemTotal_bytes{instance="web-1"})',
    );
    expect(by('cpu-used').promql('web-1')).toBe(
      '100 * (1 - avg(rate(node_cpu_seconds_total{instance="web-1",mode="idle"}[5m])))',
    );
    expect(by('uptime').promql('web-1')).toBe(
      '(time() - node_boot_time_seconds{instance="web-1"}) / 86400',
    );
    expect(by('load-per-core').promql('web-1')).toContain(
      'count(count by (cpu) (node_cpu_seconds_total{instance="web-1"}))',
    );
    expect(by('disk-used').promql('web-1')).toContain('mountpoint="/"');
  });

  it('escapes quotes in a machine name so it cannot break out of the selector', () => {
    expect(by('uptime').promql('a"b\\c')).toContain('{instance="a\\"b\\\\c"}');
  });

  it('every recipe only uses metrics it lists in `needs`', () => {
    for (const r of RECIPES) {
      const used = new Set(r.promql('x').match(/\b(node_[A-Za-z0-9_]+|up)\b/g));
      for (const m of used) expect(r.needs, `${r.id} uses ${m}`).toContain(m);
    }
  });

  it('has no jargon in the words shown to people', () => {
    for (const r of RECIPES)
      expect(`${r.title} ${r.blurb}`).not.toMatch(/gauge|counter|PromQL|label/i);
  });
});
