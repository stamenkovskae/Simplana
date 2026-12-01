import { describe, expect, it } from 'vitest';
import { GLOSSARY, explain } from './metric-glossary';

describe('explain', () => {
  it('prefers our plain sentence over Prometheus text', () => {
    expect(
      explain('aspnetcore_routing_match_attempts_total', 'Number of requests that were attempted…'),
    ).toBe(GLOSSARY['aspnetcore_routing_match_attempts_total']);
  });

  it('falls back to the Prometheus description, trimmed', () => {
    expect(explain('some_new_metric', '  Time spent in GC.  ')).toBe('Time spent in GC.');
  });

  it.each([[''], ['   ']])('shows nothing when there is no text at all (%j)', (help) =>
    expect(explain('some_new_metric', help)).toBeNull(),
  );
});

describe('GLOSSARY', () => {
  it.each([
    'up',
    'process_memory_usage_bytes',
    'orders_created_total',
    'orders_deleted_total',
    'users_registered_total',
    'http_server_request_duration_seconds',
    'dotnet_gc_collections_total',
    'aspnetcore_routing_match_attempts_total',
  ])('knows %s', (name) => expect(GLOSSARY[name]).toBeTruthy());

  it('every sentence is plain: one sentence, not too long, no jargon', () => {
    for (const [name, text] of Object.entries(GLOSSARY)) {
      expect(text.endsWith('.'), `${name} should end with a full stop`).toBe(true);
      expect(text.length, `${name} is too long`).toBeLessThanOrEqual(220);
      expect(text, `${name} uses jargon`).not.toMatch(
        /\b(counter|gauge|histogram|labels?|promql|scrape[sd]?|series)\b/i,
      );
    }
  });

  describe('wording that must stay true', () => {
    it('`up` explains that several apps add up, and where to see each one', () => {
      expect(GLOSSARY['up']).toMatch(/each app|each one/i);
      expect(GLOSSARY['up']).toContain('Split into lines');
      expect(GLOSSARY['up']).not.toMatch(/1 means yes/i);
    });

    it.each(['process_cpu_count', 'dotnet_process_cpu_count'])(
      '%s warns that several apps are added together',
      (name) => expect(GLOSSARY[name]).toContain('Split into lines'),
    );

    it('does not call the GC committed size a "clean-up system"', () => {
      expect(GLOSSARY['dotnet_gc_last_collection_memory_committed_size_bytes']).not.toMatch(
        /clean-up system/i,
      );
    });

    it('does not say a running total is "highest just after startup", and covers .NET own code', () => {
      const s = GLOSSARY['dotnet_jit_compilation_time_seconds_total'];
      expect(s).not.toMatch(/highest just after startup/i);
      expect(s).toContain("yours and .NET's own");
    });

    it('does not call every non-zero wait a struggle', () => {
      expect(GLOSSARY['dotnet_thread_pool_queue_length_total']).not.toMatch(/stays above zero/i);
    });

    it('describes both processor-time metrics the same way (no user/system split we do not show)', () => {
      expect(GLOSSARY['process_cpu_time_seconds_total']).not.toMatch(/user work/i);
    });
  });
});
