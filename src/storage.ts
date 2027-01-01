import { createDefaultConfig, normalizeConfig, REGION_NAMES, type BackgroundConfig } from './config.js';
import type { MediaStore } from './ports.js';

export const STORAGE_KEY = 'dsh-background.config.v1';

/** Browser-owned preferences work in both Web and the Desktop WebView. */
export function createConfigStore(window: Window) {
  let current = createDefaultConfig();
  let error: string | undefined;
  let disposed = false;
  let raw: string | null = null;
  const listeners = new Set<(config: BackgroundConfig) => void>();
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw !== null) current = normalizeConfig(JSON.parse(raw));
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  function notify() {
    for (const listener of listeners) listener(normalizeConfig(current));
  }
  function onStorage(event: StorageEvent) {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    try {
      if (event.storageArea && event.storageArea !== window.localStorage) return;
      // Events queue independently of saves in this window. Only adopt the latest value.
      const latest = window.localStorage.getItem(STORAGE_KEY);
      if (latest === raw) return;
      current = latest === null ? createDefaultConfig() : normalizeConfig(JSON.parse(latest));
      raw = latest;
    } catch {
      return;
    }
    error = undefined;
    notify();
  }
  function save(input: BackgroundConfig) {
    if (disposed) throw new Error('Background store disposed');
    const next = normalizeConfig(input);
    const json = JSON.stringify(next);
    if (window.localStorage.getItem(STORAGE_KEY) !== raw) {
      throw new Error('Preferences changed in another window. Reload before saving.');
    }
    window.localStorage.setItem(STORAGE_KEY, json);
    current = next;
    raw = json;
    error = undefined;
    notify();
  }
  window.addEventListener('storage', onStorage);
  return {
    load(): { config: BackgroundConfig; error?: string } {
      return { config: normalizeConfig(current), ...(error ? { error } : {}) };
    },
    save,
    async migrate(media: Pick<MediaStore, 'migrate' | 'remove'>, editing: () => boolean) {
      const original = current;
      if (!REGION_NAMES.some(name => original[name].images.some(url => /^data:image\//i.test(url)))) return;
      const created = new Set<string>();
      try {
        const next = await media.migrate(original, source => created.add(source));
        if (!created.size || disposed || original !== current || editing()) return;
        save(next);
      } catch {
        // Migration is opportunistic. Never discard a still-readable inline gallery.
      } finally {
        const retained = new Set(REGION_NAMES.flatMap(name => current[name].images));
        await Promise.allSettled([...created].filter(source => !retained.has(source)).map(source => media.remove(source)));
      }
    },
    subscribe(listener: (config: BackgroundConfig) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    dispose() {
      disposed = true;
      window.removeEventListener('storage', onStorage);
      listeners.clear();
    },
  };
}
