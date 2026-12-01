export const GLOSSARY: Record<string, string> = {
  aspnetcore_memory_pool_allocated_bytes_total:
    'Bytes of new memory the web server had to create because its pool of reusable memory had nothing free to lend. It only ever grows.',
  aspnetcore_memory_pool_evicted_bytes_total:
    'Bytes of reusable memory the web server gave back to be cleaned up because it sat idle. It only ever grows.',
  aspnetcore_memory_pool_pooled_bytes:
    'Bytes of memory the web server is holding in its pool, ready to be reused right now.',
  aspnetcore_memory_pool_rented_bytes_total:
    'Bytes of memory the web server borrowed from its pool to handle requests. It only ever grows, so look at how fast it climbs.',
  aspnetcore_routing_match_attempts_total:
    'Every web request has to be matched to one of your endpoints (pages or API routes). This counts those matching attempts, so it tracks how busy the app is.',

  dotnet_assembly_count:
    'How many .NET code libraries (assemblies) are loaded in the app right now. It normally stays steady after startup.',
  dotnet_exceptions_total:
    "How many errors (exceptions) the app's code has thrown since it started, including ones it handled. A sudden climb is worth a look.",
  dotnet_gc_collections_total:
    'How many times .NET has run its automatic memory clean-up (garbage collection) since the app started.',
  dotnet_gc_heap_total_allocated_bytes_total:
    'Roughly how many bytes of memory the app has asked for since it started. It only grows; how fast it climbs shows how hungry the code is for memory.',
  dotnet_gc_last_collection_heap_fragmentation_size_bytes:
    "How much of the app's memory was wasted in small unusable gaps at the last memory clean-up.",
  dotnet_gc_last_collection_heap_size_bytes:
    "How big the app's working memory was at the last memory clean-up, including any wasted gaps.",
  dotnet_gc_last_collection_memory_committed_size_bytes:
    "How much memory .NET had set aside for the app's own data as of the last memory clean-up.",
  dotnet_gc_pause_time_seconds_total:
    'Total seconds the app was frozen while .NET cleaned up memory, since it started. A lot of pause time makes the app feel slow.',
  dotnet_jit_compilation_time_seconds_total:
    "Total seconds .NET has spent turning code (yours and .NET's own) into machine instructions since the app started. It climbs fastest just after startup.",
  dotnet_jit_compiled_il_size_bytes_total:
    'How many bytes of code .NET has turned into machine instructions since the app started.',
  dotnet_jit_compiled_methods_total:
    'How many pieces of code (methods) .NET has turned into machine instructions since the app started.',
  dotnet_monitor_lock_contentions_total:
    'How many times code had to wait because another part of the app was already using the same lock. Many of these can slow the app down.',
  dotnet_process_cpu_count:
    'How many processor cores the app is allowed to use. Several apps shown together are added up; use Split into lines → job to see each one.',
  dotnet_process_cpu_time_seconds_total:
    'Total processor time the app has used since it started. How fast it climbs shows how hard the app is working.',
  dotnet_process_memory_working_set_bytes:
    "How much of the computer's real memory (RAM) the app is holding right now.",
  dotnet_thread_pool_queue_length_total:
    "How many tasks are waiting for a free worker thread right now. A short wait is normal; a queue that keeps growing means the app can't keep up.",
  dotnet_thread_pool_thread_count_total:
    'How many worker threads the app has running right now to do its tasks.',
  dotnet_thread_pool_work_item_count_total:
    "How many tasks the app's worker threads have finished since it started.",
  dotnet_timer_count:
    'How many timers (things set to run later, or again and again) are active in the app right now.',

  http_server_active_requests:
    'How many web requests the app is in the middle of answering right now.',
  http_server_request_duration_seconds:
    'How long the app takes to answer a web request, in seconds. Use the typical or slowest views to see how fast responses are.',
  kestrel_active_connections:
    'How many connections from browsers or other programs are open to the web server right now.',
  kestrel_connection_duration_seconds:
    'How long each connection to the web server stays open, in seconds.',
  kestrel_queued_connections:
    'How many connections are waiting for the web server to start handling them. It should stay near zero.',

  orders_created_total: 'How many orders this app has created since it last started.',
  orders_deleted_total: 'How many orders have been deleted since the app last started.',
  users_registered_total: 'How many users have registered since the app last started.',

  process_cpu_count:
    'How many processor cores the app can use. Several apps shown together are added up; use Split into lines → job to see each one.',
  process_cpu_time_seconds_total:
    'Total processor time the app has used since it started. How fast it climbs shows how hard the app is working.',
  process_memory_usage_bytes:
    "How much of the computer's real memory (RAM) the app is using right now.",
  process_memory_virtual_bytes:
    "How much memory the operating system has set aside for the app, even if the app isn't using all of it yet.",
  process_thread_count: 'How many threads (parallel lines of work) the app has running right now.',

  scrape_duration_seconds:
    "How long Prometheus took to collect this app's metrics on its latest visit, in seconds. A rising number means the app is slow to report.",
  scrape_samples_post_metric_relabeling:
    'How many measurements from this app Prometheus kept after its own filtering.',
  scrape_samples_scraped:
    'How many measurements this app handed to Prometheus on its latest visit.',
  scrape_series_added:
    "How many brand-new measurements (not seen before) appeared in this app's latest report to Prometheus.",
  target_info:
    "Facts about each app Prometheus watches, such as its name and version. It isn't a number that changes over time.",
  up: 'For each app Prometheus watches: 1 if it could be reached on the latest visit, 0 if not. Several apps add up (2 when both are fine); use Split into lines → job to see each one.',
};

export function explain(name: string, help: string): string | null {
  return GLOSSARY[name] ?? (help.trim() || null);
}
