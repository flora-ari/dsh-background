import { REGION_NAMES, type BackgroundConfig } from './config.js';
import { createImageDatabase, imageKey } from './media/database.js';
import { asDataUrl, decodeImage, prepareImage } from './media/images.js';
import type { MediaStore } from './ports.js';

const LOCAL = /^idb:\/\/[A-Za-z0-9_-]{1,128}$/;
const DATA = /^data:image\//i;

interface CachedImage {
  blob?: Promise<Blob>;
  url?: string;
  refs: number;
  removed?: boolean;
}

export function createMediaStore(window: Window): MediaStore {
  const browser = window as Window & typeof globalThis;
  const db = createImageDatabase(window);
  const cache = new Map<string, CachedImage>();
  let disposed = false;

  function checkActive() {
    if (disposed) throw new Error('Media store disposed');
  }

  async function rewrite(config: BackgroundConfig, match: RegExp, convert: (source: string) => Promise<string>) {
    checkActive();
    const result = structuredClone(config);
    const replacements = new Map<string, string>();
    // Decode one distinct image at a time to bound peak memory on gallery imports.
    for (const region of REGION_NAMES) {
      const images = result[region].images;
      for (const [index, source] of images.entries()) {
        if (!match.test(source)) continue;
        const next = replacements.get(source) ?? await convert(source);
        checkActive();
        replacements.set(source, next);
        images[index] = next;
      }
    }
    return result;
  }

  function revoke(entry: CachedImage) {
    if (entry.url) browser.URL.revokeObjectURL(entry.url);
    entry.url = undefined;
  }

  return {
    async importImage(blob, compress = false) {
      checkActive();
      const { original, thumbnail } = await prepareImage(browser, blob, compress);
      checkActive();
      try {
        return await db.add(original, thumbnail);
      } catch {
        checkActive();
        const data = await asDataUrl(browser, original);
        checkActive();
        return data;
      }
    },
    migrate(config, created) {
      return rewrite(config, DATA, async source => {
        // A fragment can select an SVG view; it is not part of the image bytes.
        if (source.includes('#')) return source;
        let local: string;
        try {
          const { original, thumbnail } = await prepareImage(browser, decodeImage(browser, source), false);
          local = await db.add(original, thumbnail);
        } catch {
          return source;
        }
        created?.(local);
        return local;
      });
    },
    inline(config) {
      return rewrite(config, LOCAL, async source => asDataUrl(browser, await db.read(source)));
    },
    async acquire(source, thumbnail = false) {
      checkActive();
      if (!LOCAL.test(source)) return { url: source, release() {} };
      const key = imageKey(source, thumbnail);
      const entry: CachedImage = cache.get(key) ?? { refs: 0 };
      if (entry.removed) throw new Error(`Missing local image: ${source}`);
      cache.set(key, entry);
      // Reserve before awaiting: the previous lease may be released in the same tick.
      entry.refs++;
      let released = false;
      function release() {
        if (released) return;
        released = true;
        if (--entry.refs === 0) {
          cache.delete(key);
          revoke(entry);
        }
      }
      try {
        if (!entry.url) {
          entry.blob ??= db.read(source, thumbnail);
          const blob = await entry.blob;
          checkActive();
          entry.url ??= browser.URL.createObjectURL(blob);
          entry.blob = undefined;
        }
        return { url: entry.url, release };
      } catch (error) {
        release();
        throw error;
      }
    },
    async remove(source) {
      if (!LOCAL.test(source)) return;
      await db.remove(source);
      for (const thumbnail of [false, true]) {
        const entry = cache.get(imageKey(source, thumbnail));
        if (entry) entry.removed = true;
      }
    },
    dispose() {
      disposed = true;
      for (const entry of cache.values()) revoke(entry);
      cache.clear();
      db.close();
    },
  };
}
