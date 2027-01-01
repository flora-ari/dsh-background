import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApplication } from '../src/application';
import { normalizeConfig } from '../src/config';
import { createConfigStore, STORAGE_KEY } from '../src/storage';
import { meta as display } from '../src/index';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const { media, renderer } = vi.hoisted(() => ({
  media: {
    acquire: vi.fn(), inline: vi.fn(), importImage: vi.fn(), migrate: vi.fn(),
    dispose: vi.fn(), remove: vi.fn(async (_source: string) => {}),
  },
  renderer: { update: vi.fn(), select: vi.fn(), next: vi.fn(), setPaused: vi.fn(), dispose: vi.fn() },
}));
vi.mock('../src/renderer', () => ({ mountBackgrounds: () => renderer }));
vi.mock('../src/media-store', () => ({ createMediaStore: () => media }));

const config = normalizeConfig({ chat: { images: ['idb://one', 'idb://two'] } });
let app: ReturnType<typeof createApplication>;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  app = createApplication(window);
});
afterEach(() => { app.dispose(); localStorage.clear(); vi.useRealTimers(); });

it('coalesces previews and cancels only the owning page, never another page’s save', () => {
  const a = app.createSession(), b = app.createSession();
  a.preview({ ...config, enabled: false });
  b.preview({ ...config, showSidebarEntry: false });
  a.cancel();
  vi.advanceTimersToNextFrame();
  expect(renderer.update).toHaveBeenCalledExactlyOnceWith({ ...config, showSidebarEntry: false });
  expect(a.load().config).toEqual(config);
  b.cancel();
  expect(renderer.update).toHaveBeenLastCalledWith(config);
  b.preview(config);
  a.save({ ...config, enabled: false });
  b.cancel();
  vi.advanceTimersToNextFrame();
  expect(renderer.update).toHaveBeenLastCalledWith({ ...config, enabled: false });
  expect(b.load().config.enabled).toBe(false);
});

it('keeps commands transient, respects a focused tab and flushes the draft before selecting', () => {
  const panel = app.createSession();
  panel.focus('fullscreen');
  panel.preview(config);
  panel.select('chat', 1);
  expect(renderer.update.mock.invocationCallOrder[0]).toBeLessThan(renderer.select.mock.invocationCallOrder[0]);
  app.actions.next();
  expect(renderer.next).toHaveBeenCalledWith('fullscreen');
  app.actions.togglePause();
  expect(renderer.setPaused).toHaveBeenCalledWith(true);
  app.actions.toggle();
  expect(renderer.update).toHaveBeenLastCalledWith({ ...config, enabled: false });
  app.actions.toggle();
  expect(renderer.update).toHaveBeenLastCalledWith(config);
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(config);
});

it('can temporarily show a saved disabled gallery without persisting that override', () => {
  app.createSession().save({ ...config, enabled: false });
  expect(app.actions.isHidden()).toBe(true);
  app.actions.toggle();
  expect(renderer.update).toHaveBeenLastCalledWith(config);
  expect(app.actions.load().config.enabled).toBe(false);
  app.actions.toggle();
  expect(app.actions.isHidden()).toBe(true);
});

it('preserves shared assets and never deletes a gallery before its replacement is durable', async () => {
  const panel = app.createSession();
  const next = normalizeConfig({ sidebar: { images: ['idb://one'] } });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
  expect(() => panel.save(next)).toThrow('quota');
  expect(media.remove).not.toHaveBeenCalled();
  panel.save(next);
  expect(media.remove).toHaveBeenCalledExactlyOnceWith('idb://two');
  media.importImage.mockResolvedValueOnce('idb://late');
  const late = panel.importImage(new Blob());
  panel.cancel();
  await late;
  expect(media.remove).toHaveBeenCalledWith('idb://late');
});

it('rejects a stale save before its storage event and ignores a delayed event after a newer save', () => {
  const other = createConfigStore(window);
  const stale = other.load().config;
  const session = app.createSession();
  const next = normalizeConfig({ chat: { images: ['idb://two'] } });
  session.save(next);
  expect(() => other.save(stale)).toThrow();
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(next);
  window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: JSON.stringify(config) }));
  expect(other.load().config).toEqual(next);
  expect(session.load().config).toEqual(next);
  other.dispose();
});

it('releases staged assets and preview frames on disposal without removing saved images', async () => {
  const panel = app.createSession();
  media.importImage.mockResolvedValueOnce('idb://draft');
  await panel.importImage(new Blob());
  panel.preview(config);
  app.dispose(); app.dispose();
  vi.advanceTimersToNextFrame();
  expect(renderer.update).not.toHaveBeenCalled();
  expect(media.remove).toHaveBeenCalledExactlyOnceWith('idb://draft');
  expect(renderer.dispose).toHaveBeenCalledOnce();
  expect(media.dispose).toHaveBeenCalledOnce();
});

it.each(['success', 'newer', 'editing', 'quota', 'dispose'])('guards automatic migration: %s', async mode => {
  const original = JSON.stringify({ chat: { images: ['data:image/png;base64,AA=='] } });
  localStorage.setItem(STORAGE_KEY, original);
  const store = createConfigStore(window);
  media.migrate.mockImplementationOnce(async (_, created) => {
    created('idb://migrated');
    return normalizeConfig({ chat: { images: ['idb://migrated'] } });
  });
  const migration = store.migrate(media, () => mode === 'editing');
  if (mode === 'newer') localStorage.setItem(STORAGE_KEY, '{}');
  if (mode === 'quota') vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
  if (mode === 'dispose') store.dispose();
  await migration;
  if (mode === 'success') {
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).chat.images).toEqual(['idb://migrated']);
    expect(media.remove).not.toHaveBeenCalled();
  } else {
    expect(localStorage.getItem(STORAGE_KEY)).toBe(mode === 'newer' ? '{}' : original);
    expect(media.remove).toHaveBeenCalledExactlyOnceWith('idb://migrated');
  }
  store.dispose();
});

it('exports exactly the bilingual metadata the host can discover without executing the entry', () => {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(manifest.dsh.manifestVersion).toBe(1);
  expect(manifest.dsh.client.immediately).toBeUndefined();
  expect(manifest.engines.dsh).toBeTruthy();
  for (const locale of ['en', 'zh'] as const) {
    const file = createRequire(import.meta.url).resolve(`dsh-background-ari/locale/${locale}.json`);
    const json = JSON.parse(readFileSync(file, 'utf8'));
    expect(json.meta).toEqual({ title: display.title[locale], description: display.description[locale] });
  }
});
