import type { ProxyJson } from './metrics-catalog';

export const DEFAULT_URL = 'http://localhost:9090';

export function cleanUrl(raw: unknown): string | { error: string } {
  if (typeof raw !== 'string' || raw.length > 500) return { error: 'Enter a URL.' };
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { error: "That isn't a valid URL. Example: http://localhost:9090" };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { error: 'The URL has to start with http:// or https://.' };
  }
  if (url.username || url.password) return { error: "Login details in the URL aren't supported yet." };
  return (url.origin + url.pathname).replace(/\/+$/, '');
}

export function loadDatasource(read: () => string, fallback: string | undefined): string {
  try {
    const saved = cleanUrl(JSON.parse(read()).url);
    if (typeof saved === 'string') return saved;
  } catch {
  }
  const env = cleanUrl(fallback ?? DEFAULT_URL);
  return typeof env === 'string' ? env : DEFAULT_URL;
}

export async function saveDatasource(
  body: unknown,
  f: typeof fetch,
  write: (json: string) => void,
): Promise<ProxyJson<{ url: string; version: string }>> {
  const url = cleanUrl((body as { url?: unknown } | null)?.url);
  if (typeof url !== 'string') return { status: 400, body: url };

  let version: string;
  try {
    const res = await f(`${url}/api/v1/status/buildinfo`, { signal: AbortSignal.timeout(5_000) });
    const json = await res.json();
    if (!res.ok || json?.status !== 'success') throw new Error();
    version = String(json.data?.version ?? 'unknown');
  } catch {
    return { status: 400, body: { error: `No Prometheus answered at ${url}. Nothing was saved.` } };
  }

  try {
    write(JSON.stringify({ url }, null, 2));
  } catch {
    return { status: 500, body: { error: "Prometheus answered, but the setting couldn't be saved." } };
  }
  return { status: 200, body: { url, version } };
}
