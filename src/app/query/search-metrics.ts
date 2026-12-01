import { MetricInfo } from './advanced-query';
import { explain } from './metric-glossary';

export function searchMetrics(metrics: MetricInfo[], term: string): MetricInfo[] {
  const words = term
    .toLowerCase()
    .split(/[\s_]+/)
    .filter(Boolean);
  if (!words.length) return metrics;

  const hits: { metric: MetricInfo; inName: number }[] = [];
  for (const metric of metrics) {
    const name = `${metric.name} ${metric.name.replace(/([a-z])([A-Z])/g, '$1 $2')}`
      .replace(/_/g, ' ')
      .toLowerCase();
    const text = `${name} ${metric.help} ${explain(metric.name, metric.help) ?? ''}`.toLowerCase();
    if (!words.every((w) => text.includes(w))) continue;
    hits.push({ metric, inName: words.filter((w) => name.includes(w)).length });
  }
  return hits.sort((a, b) => b.inName - a.inName).map((h) => h.metric);
}
