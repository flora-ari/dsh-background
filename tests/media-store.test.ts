import { IDBDatabase, IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultConfig, normalizeConfig } from '../src/config';
import { createMediaStore } from '../src/media-store';

const remote = 'https://example.test/a.png';
const data = 'data:image/png;base64,AQID';
const png = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
const gallery = (...images: string[]) => {
  const config = createDefaultConfig();
  config.chat.images = images;
  return config;
};

let store: ReturnType<typeof createMediaStore>;
let sequence = 0;
const createURL = vi.fn((_blob: Blob) => `blob:test-${++sequence}`);
const revokeURL = vi.fn();

beforeEach(() => {
  // Node's structuredClone does not recognize jsdom Blobs used by fake-indexeddb.
  const clone = globalThis.structuredClone;
  vi.stubGlobal('structuredClone', (value: unknown) => value instanceof Blob ? value.slice(0, value.size, value.type) : clone(value));
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = createURL;
    static revokeObjectURL = revokeURL;
  });
  vi.stubGlobal('fetch', vi.fn());
  store = createMediaStore(window);
});

afterEach(() => {
  store.dispose();
  vi.unstubAllGlobals();
});

function mockCanvas() {
  const close = vi.fn();
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 4000, height: 2000, close })));
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => {
    callback(new Blob(['w'], { type }));
  });
  return { close, drawImage, encode };
}

describe('local media and portable JSON', () => {
  it('migrates each distinct data URL once and inlines originals without changing the input or fetching URLs', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>蓝 + 50%</text></svg>';
    const encoded = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    const existing = await store.importImage(png());
    const input = gallery(encoded, data, existing, remote, data);
    input.chat.styles = [{ opacity: 0.25 }];
    input.sidebar.images = [encoded];
    const created = vi.fn();
    const migrated = await store.migrate(input, created);
    expect(created).toHaveBeenCalledTimes(2);
    const [a, b] = created.mock.calls.map(([source]) => source);
    expect(a).toMatch(/^idb:\/\/[A-Za-z0-9_-]{1,128}$/);
    expect(b).not.toBe(a);
    expect(migrated.chat.images).toEqual([a, b, existing, remote, b]);
    expect(migrated.sidebar.images).toEqual([a]);
    expect(normalizeConfig(migrated)).toEqual(migrated);
    expect(input.chat.images).toEqual([encoded, data, existing, remote, data]);
    expect(await store.migrate(migrated, created)).toEqual(migrated);
    expect(created).toHaveBeenCalledTimes(2);
    store.dispose();
    store = createMediaStore(window);
    const reads = vi.spyOn(IDBObjectStore.prototype, 'get');
    const portable = await store.inline(migrated);
    expect(reads).toHaveBeenCalledTimes(3);
    const svgUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    expect(portable.chat.images).toEqual([svgUrl, data, data, remote, data]);
    expect(portable.sidebar.images).toEqual([svgUrl]);
    expect(portable.chat.styles).toEqual(input.chat.styles);
    expect(normalizeConfig(JSON.parse(JSON.stringify(portable)))).toEqual(portable);
    expect(migrated.sidebar.images).toEqual([a]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('preserves URL fragments without treating an encoded hash in SVG content as a fragment', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><view id="v"/><rect fill="#fff"/></svg>';
    const encoded = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    const fragment = `${encoded}#v`;
    const created = vi.fn();
    const input = gallery(fragment, `${data}#preview`, fragment);
    const migrated = await store.migrate(input, created);
    expect(created).not.toHaveBeenCalled();
    expect(migrated).toEqual(input);
    const lease = await store.acquire(migrated.chat.images[0]);
    expect(lease.url).toBe(fragment);
    lease.release();
    expect(await store.inline(migrated)).toEqual(input);
    const plain = await store.migrate(gallery(encoded), created);
    expect(created).toHaveBeenCalledExactlyOnceWith(plain.chat.images[0]);
    expect((await store.inline(plain)).chat.images).toEqual([`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`]);
  });

  it('preserves binary percent escapes, malformed inputs and already portable sources', async () => {
    const malformed = 'data:image/png;base64,!!';
    const created = vi.fn();
    const result = await store.migrate(gallery('data:image/png,%89PNG', malformed, remote), created);
    expect(created).toHaveBeenCalledTimes(1);
    expect((await store.inline(result)).chat.images).toEqual(['data:image/png;base64,iVBORw==', malformed, remote]);
    await expect(store.importImage(new Blob(['test'], { type: 'text/plain' }))).rejects.toThrow();
  });

  it('keeps data URLs when IndexedDB is unavailable and fails explicitly for missing exports', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const created = vi.fn();
    const input = gallery(data, 'data:image/svg+xml,%3Csvg%2F%3E');
    expect(await store.migrate(input, created)).toEqual(input);
    expect(created).not.toHaveBeenCalled();
    expect(await store.importImage(png())).toBe(data);
    await expect(store.inline(gallery('idb://missing'))).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not return a local reference when a successful request later aborts', async () => {
    const add = IDBObjectStore.prototype.add;
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(function (this: IDBObjectStore, value, key) {
      const request = add.call(this, value, key);
      request.onsuccess = () => this.transaction.abort();
      return request;
    });
    expect(await store.importImage(png())).toBe(data);
    expect(await store.importImage(png())).toMatch(/^idb:\/\//);
  });

  it('uses a local img to thumbnail SVGs rejected by createImageBitmap', async () => {
    const { drawImage } = mockCanvas();
    vi.mocked(window.createImageBitmap).mockRejectedValueOnce(new Error('no intrinsic dimensions'));
    const image = document.createElement('img');
    image.width = 100;
    image.height = 200;
    image.decode = vi.fn(async () => {});
    vi.spyOn(document, 'createElement').mockReturnValueOnce(image);
    const result = await store.migrate(gallery('data:image/svg+xml,%3Csvg%2F%3E'));
    expect(image.src).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(drawImage).toHaveBeenCalledWith(image, 0, 0, 100, 200);
    const thumbnail = await store.acquire(result.chat.images[0], true);
    expect(createURL.mock.calls[0][0].type).toBe('image/webp');
    thumbnail.release();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('compresses only on request and only with a smaller WebP, retaining the original on encoder failure', async () => {
    const { close, encode } = mockCanvas();
    const original = await store.importImage(png());
    expect(encode).toHaveBeenCalledTimes(1);
    const compressed = await store.importImage(png(), true);
    encode.mockImplementation((callback, type) => callback(new Blob(['oversized'], { type })));
    const larger = await store.importImage(png(), true);
    encode.mockImplementation(() => { throw new Error('encoder failed'); });
    const failed = await store.importImage(png(), true);
    expect(close).toHaveBeenCalledTimes(4);
    expect((await store.inline(gallery(original, compressed, larger, failed))).chat.images)
      .toEqual([data, 'data:image/webp;base64,dw==', data, data]);
  });
});

describe('image leases', () => {
  it('passes ordinary sources through without touching the network, database or URL registry', async () => {
    const open = vi.spyOn(window.indexedDB, 'open');
    for (const source of [data, remote]) {
      const lease = await store.acquire(source, true);
      expect(lease.url).toBe(source);
      lease.release();
      await store.remove(source);
    }
    expect(open).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(createURL).not.toHaveBeenCalled();
    expect(revokeURL).not.toHaveBeenCalled();
  });

  it('shares pending reads by variant and revokes each URL only after the last lease', async () => {
    const { drawImage } = mockCanvas();
    const source = await store.importImage(png());
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 256, 128);
    const read = vi.spyOn(IDBObjectStore.prototype, 'get');
    const [a, b, c, d] = await Promise.all([store.acquire(source), store.acquire(source), store.acquire(source, true), store.acquire(source, true)]);
    expect(read).toHaveBeenCalledTimes(2);
    expect(createURL).toHaveBeenCalledTimes(2);
    expect(createURL.mock.calls.map(([blob]) => blob.type).sort()).toEqual(['image/png', 'image/webp']);
    expect(a.url).toBe(b.url);
    expect(c.url).toBe(d.url);
    expect(a.url).not.toBe(c.url);
    a.release();
    a.release();
    c.release();
    expect(revokeURL).not.toHaveBeenCalled();
    const pending = store.acquire(source);
    b.release();
    const e = await pending;
    expect(e.url).toBe(a.url);
    expect(revokeURL).not.toHaveBeenCalled();
    d.release();
    expect(revokeURL).toHaveBeenCalledExactlyOnceWith(c.url);
    e.release();
    expect(revokeURL).toHaveBeenLastCalledWith(a.url);
    const next = await store.acquire(source);
    expect(next.url).not.toBe(a.url);
    store.dispose();
    next.release();
    store.dispose();
    expect(revokeURL).toHaveBeenCalledTimes(3);
  });

  it('falls back to the original for unavailable thumbnails and keeps existing leases valid after deletion', async () => {
    const source = await store.importImage(png());
    const thumbnail = await store.acquire(source, true);
    expect(createURL.mock.calls[0][0].type).toBe('image/png');
    await store.remove(source);
    expect(revokeURL).not.toHaveBeenCalled();
    await expect(store.acquire(source, true)).rejects.toThrow();
    thumbnail.release();
    expect(revokeURL).toHaveBeenCalledExactlyOnceWith(thumbnail.url);
    await expect(store.inline(gallery(source))).rejects.toThrow();
    await expect(store.acquire(source)).rejects.toThrow();
  });

  it('evicts failed shared reads so a later acquire can retry', async () => {
    const source = await store.importImage(png());
    const get = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementationOnce(() => { throw new Error('interrupted read'); });
    const leases = await Promise.allSettled([store.acquire(source), store.acquire(source)]);
    expect(leases.map(lease => lease.status)).toEqual(['rejected', 'rejected']);
    const retry = await store.acquire(source);
    expect(get).toHaveBeenCalledTimes(2);
    retry.release();
    expect(revokeURL).toHaveBeenCalledExactlyOnceWith(retry.url);
  });

  it('rolls back a write disposed between request success and commit', async () => {
    const add = IDBObjectStore.prototype.add;
    let source = '';
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(function (this: IDBObjectStore, value, key) {
      const request = add.call(this, value, key);
      source = String(key);
      request.onsuccess = () => store.dispose();
      return request;
    });
    const created = vi.fn();
    await expect(store.migrate(gallery(data), created)).rejects.toThrow();
    expect(source).toMatch(/^idb:\/\//);
    expect(created).not.toHaveBeenCalled();
    store = createMediaStore(window);
    await expect(store.acquire(source)).rejects.toThrow('Missing local image');
  });

  it('completes queued removals and late migration rollback without retaining connections', async () => {
    mockCanvas();
    const first = await store.importImage(png());
    const second = await store.importImage(png());
    const close = vi.spyOn(IDBDatabase.prototype, 'close');
    const queued = store.remove(first);
    store.dispose();
    await queued;
    await store.remove(second);
    expect(close).toHaveBeenCalledTimes(2);
    store = createMediaStore(window);
    for (const source of [first, second]) {
      await expect(store.acquire(source)).rejects.toThrow('Missing local image');
      await expect(store.acquire(source, true)).rejects.toThrow('Missing local image');
    }
  });

  it('closes even a pending database open without creating a late object URL', async () => {
    const source = await store.importImage(png());
    store.dispose();
    await Promise.resolve();
    const close = vi.spyOn(IDBDatabase.prototype, 'close');
    store = createMediaStore(window);
    const pending = store.acquire(source);
    store.dispose();
    await expect(pending).rejects.toThrow();
    expect(close).toHaveBeenCalledTimes(1);
    expect(createURL).not.toHaveBeenCalled();
    await expect(store.acquire(source)).rejects.toThrow();
    await expect(store.importImage(png())).rejects.toThrow();
  });
});
