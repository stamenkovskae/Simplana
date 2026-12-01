import { describe, expect, it, vi } from 'vitest';
import { cleanUrl, loadDatasource, saveDatasource } from './datasource';

const answers = (json: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => json }) as Response);
const missing = () => {
  throw new Error('ENOENT');
};

describe('cleanUrl', () => {
  it.each([
    ['http://localhost:9090', 'http://localhost:9090'],
    [' https://prom.example.com/prometheus/// ', 'https://prom.example.com/prometheus'],
    ['http://prom:9090/?x=1#y', 'http://prom:9090'],
  ])('accepts %j', (raw, want) => expect(cleanUrl(raw)).toBe(want));

  it.each([[''], ['nope'], ['file:///etc/passwd'], ['ftp://x'], ['http://u:p@prom:9090'], [42]])(
    'rejects %j',
    (bad) => expect(cleanUrl(bad)).toHaveProperty('error'),
  );
});

describe('loadDatasource', () => {
  it('prefers the saved value, then the env value, then the default', () => {
    expect(loadDatasource(missing, undefined)).toBe('http://localhost:9090');
    expect(loadDatasource(missing, 'http://env:9090/')).toBe('http://env:9090');
    expect(loadDatasource(() => '{"url":"http://saved:9090"}', 'http://env:9090')).toBe('http://saved:9090');
    expect(loadDatasource(() => '{"url":"file:///x"}', 'http://env:9090')).toBe('http://env:9090');
  });
});

describe('saveDatasource', () => {
  it('saves after Prometheus answers', async () => {
    const write = vi.fn();
    const f = answers({ status: 'success', data: { version: '3.1.0' } });
    const r = await saveDatasource({ url: 'http://prom:9090/' }, f, write);
    expect(r).toEqual({ status: 200, body: { url: 'http://prom:9090', version: '3.1.0' } });
    expect(f).toHaveBeenCalledWith('http://prom:9090/api/v1/status/buildinfo', expect.anything());
    expect(JSON.parse(write.mock.calls[0][0])).toEqual({ url: 'http://prom:9090' });
  });

  it('saves nothing when nothing answers, or it is not Prometheus', async () => {
    const write = vi.fn();
    const down = vi.fn(async () => Promise.reject(new TypeError('refused')));
    expect((await saveDatasource({ url: 'http://x' }, down, write)).status).toBe(400);
    expect((await saveDatasource({ url: 'http://x' }, answers('<html>'), write)).status).toBe(400);
    expect(write).not.toHaveBeenCalled();
  });

  it('never fetches an invalid URL', async () => {
    const f = answers({});
    expect((await saveDatasource({ url: 'file:///etc' }, f, vi.fn())).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});
