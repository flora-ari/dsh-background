import { normalizeConfig, REGION_NAMES, type BackgroundConfig, type RegionName } from './config.js';
import { createMediaStore } from './media-store.js';
import { mountBackgrounds } from './renderer.js';
import { createConfigStore } from './storage.js';
import type { HostActions, SettingsSession } from './ports.js';

function sources(config: BackgroundConfig) {
  return new Set(REGION_NAMES.flatMap(region => config[region].images));
}

export function createApplication(window: Window, selectors: Partial<Record<RegionName, string>> = {}) {
  const store = createConfigStore(window);
  const media = createMediaStore(window);
  const failures = new Set<string>();
  const failureListeners = new Set<() => void>();
  const staged = new Set<Set<string>>();
  let saved = store.load().config;
  let preview: { owner: SettingsSession; config: BackgroundConfig } | undefined;
  let frame: number | undefined;
  let focused: RegionName = 'chat';
  let visibilityOverride: boolean | undefined;
  let paused = false;
  let disposed = false;

  function onFailure(source: string, failed: boolean) {
    if (disposed || failures.has(source) === failed) return;
    if (failed) failures.add(source); else failures.delete(source);
    for (const notify of failureListeners) notify();
  }
  const renderer = mountBackgrounds(window.document, saved, selectors, { media, onFailure });
  function render() {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    frame = undefined;
    if (disposed) return;
    const config = preview?.config ?? saved;
    if (config.enabled === visibilityOverride) visibilityOverride = undefined;
    renderer.update(visibilityOverride === undefined ? config : { ...config, enabled: visibilityOverride });
    if (failures.size) {
      const keep = sources(config);
      for (const source of failures) if (!keep.has(source)) onFailure(source, false);
    }
  }

  function discard(candidates: Set<string>) {
    if (!candidates.size) return;
    const keep = sources(saved);
    for (const source of candidates) {
      if (source.startsWith('idb://') && !keep.has(source)) {
        // A failed cleanup must never turn a completed preferences write into a failed save.
        void media.remove(source).catch(() => {});
      }
    }
  }
  const unsubscribe = store.subscribe(config => {
    saved = config;
    preview = undefined;
    render();
  });
  void store.migrate(media, () => !!preview);

  const actions: HostActions = {
    load: store.load, subscribe: store.subscribe,
    isHidden: () => !(visibilityOverride ?? preview?.config.enabled ?? saved.enabled),
    isPaused: () => paused,
    toggle() {
      const enabled = preview?.config.enabled ?? saved.enabled;
      visibilityOverride = visibilityOverride === undefined ? !enabled : undefined;
      render();
    },
    next() { if (frame !== undefined) render(); renderer.next(focused); },
    togglePause() { paused = !paused; renderer.setPaused(paused); },
  };

  function createSession(): SettingsSession {
    let pending = new Set<string>();
    function track(batch: Set<string>, source: string) {
      if (!source.startsWith('idb://')) return;
      if (batch !== pending || disposed) return discard(new Set([source]));
      batch.add(source);
      staged.add(batch);
    }
    function finish() {
      staged.delete(pending);
      discard(pending);
      pending = new Set();
    }
    const session: SettingsSession = {
      load: store.load, subscribe: store.subscribe,
      acquire: media.acquire, inline: media.inline,
      async importImage(blob, compress) {
        const batch = pending;
        const source = await media.importImage(blob, compress);
        track(batch, source);
        return source;
      },
      migrate(config) {
        const batch = pending;
        return media.migrate(normalizeConfig(config), source => track(batch, source));
      },
      failed: source => failures.has(source),
      subscribeFailures(listener) {
        failureListeners.add(listener);
        return () => { failureListeners.delete(listener); };
      },
      focus(region) { focused = region; },
      preview(config) {
        if (disposed) return;
        preview = { owner: session, config: normalizeConfig(config) };
        frame ??= window.requestAnimationFrame(render);
      },
      select(region, index) {
        if (frame !== undefined) render();
        renderer.select(region, index);
      },
      cancel() {
        if (disposed) return;
        if (preview?.owner === session) {
          preview = undefined;
          render();
        }
        finish();
      },
      save(config) {
        const previous = saved;
        store.save(config);
        discard(sources(previous));
        finish();
      },
    };
    return session;
  }

  return {
    actions, createSession,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      unsubscribe();
      store.dispose();
      renderer.dispose();
      for (const batch of staged) discard(batch);
      staged.clear();
      failureListeners.clear();
      media.dispose();
    },
  };
}
