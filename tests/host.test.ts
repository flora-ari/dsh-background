import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { normalizeConfig, type BackgroundConfig } from '../src/config';
import { installHost, type ClientContext } from '../src/host';
import type { Dictionaries, HostActions, Language } from '../src/ports';
import { mountSettingsIcon } from '../src/settings-icon';

type Dispose = () => void;
type Scope = Parameters<Parameters<NonNullable<ClientContext['inject']>>[1]>[0];
type Shortcut = Parameters<NonNullable<Scope['shortcuts']>['register']>[0];
type Command = Parameters<NonNullable<Scope['commandUi']>['register']>[0];
type Slot = Parameters<ClientContext['slots']['register']>[0];
const messages = { zh: { 'ui.draft': '草稿 {name}' }, en: { 'ui.draft': 'Draft {name}' } };
const cleanups: Dispose[] = [];

afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function host(services?: Scope, visible = true) {
  let config = normalizeConfig({ showSidebarEntry: visible });
  const listeners = new Set<(config: BackgroundConfig) => void>();
  const slots = new Map<string, { options: Slot; component: React.ComponentType }>();
  const injections = new Map<string, () => Dispose>();
  const actions = {
    load: () => ({ config }),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    toggle: vi.fn(), next: vi.fn(), togglePause: vi.fn(), isHidden: vi.fn(() => false), isPaused: vi.fn(() => false),
  } satisfies HostActions;
  const ctx: ClientContext = {
    effect: apply => apply(),
    slots: {
      inject(name, apply) {
        injections.set(name, apply);
        const dispose = apply();
        return () => { dispose(); injections.delete(name); };
      },
      register(options, component) {
        expect(injections.has(options.name)).toBe(true);
        expect(slots.has(options.name)).toBe(false);
        slots.set(options.name, { options, component: component as React.ComponentType });
        return () => { expect(slots.delete(options.name)).toBe(true); };
      },
    },
  };
  if (services) ctx.inject = (names, apply) => {
    if (!names.every(name => services[name])) return;
    const off = apply({ get: key => services[key] });
    return { dispose() { off?.(); } };
  };
  const install = (factory: (lang: Language) => React.ComponentType = () => () => null) => {
    const uninstall = installHost(ctx, React, 'icon.png', actions, messages, factory);
    cleanups.push(uninstall);
    return uninstall;
  };
  function label(name: string) {
    const options = slots.get(name)!.options;
    if ('label' in options) return typeof options.label === 'function' ? options.label() : options.label;
  }
  function showSidebar(showSidebarEntry: boolean) {
    config = { ...config, showSidebarEntry };
    for (const listener of listeners) listener(config);
  }
  return { ctx, actions, slots, injections, listeners, install, showSidebar, label };
}

it('keeps the keyed pages when the optional sidebar is hidden on a slots-only host', () => {
  const app = host(undefined, false);
  const off = app.install(language => {
    expect(language.getSnapshot()).toBe('zh');
    expect(language.t('ui.draft', { name: '$&' })).toBe('草稿 $&');
    return () => null;
  });
  expect(app.injections.size).toBe(5);
  expect(app.slots.has('sidebar.panellist')).toBe(false);
  const main = app.slots.get('main');
  const settings = app.slots.get('settings.section');
  expect(main?.options).toMatchObject({ key: 'dsh-background' });
  expect(app.slots.get('plugins.bundle.config')?.options).toMatchObject({ key: 'dsh-background-ari' });
  app.showSidebar(true);
  const sidebar = app.slots.get('sidebar.panellist');
  expect(sidebar?.options).toMatchObject({ order: 20, label: '背景设置', id: 'dsh-background' });
  expect(sidebar?.component).toBe(app.slots.get('settings.section.icon')?.component);
  app.showSidebar(true);
  expect(app.slots.get('sidebar.panellist')).toBe(sidebar);
  app.showSidebar(false);
  expect(app.slots.has('sidebar.panellist')).toBe(false);
  expect(app.slots.get('main')).toBe(main);
  expect(app.slots.get('settings.section')).toBe(settings);
  off();
  app.showSidebar(true);
  expect(app.slots.size + app.injections.size + app.listeners.size).toBe(0);
});

it('updates list labels and mounted React copy without remounting the draft', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let active: keyof Dictionaries = 'zh';
  let dict!: Dictionaries;
  const notify = new Set<() => void>();
  const unregister = vi.fn();
  const app = host({ locale: {
    register(namespace, dictionaries) {
      expect(namespace).toBe('dsh-background');
      dict = dictionaries;
      return unregister;
    },
    bind: ns => (key, params) => {
      expect(ns).toBe('dsh-background');
      return dict[active][key].replace('{name}', String(params?.name));
    },
    subscribe(fn) { notify.add(fn); return () => notify.delete(fn); },
    getSnapshot: () => ({ active }),
  } });
  const off = app.install(language => function Draft() {
    React.useSyncExternalStore(language.subscribe, language.getSnapshot);
    const [count, set] = React.useState(0);
    return React.createElement('button', { onClick: () => set(count + 1) }, language.t('ui.draft', { name: count }));
  });
  const section = app.slots.get('settings.section')!;
  const div = document.createElement('div');
  const root = createRoot(div);
  cleanups.push(() => React.act(() => root.unmount()));
  React.act(() => root.render(React.createElement(section.component)));
  React.act(() => div.querySelector('button')!.click());
  expect(div.textContent).toBe('草稿 1');
  expect(app.label('settings.section')).toBe('背景');
  expect(app.label('sidebar.panellist')).toBe('背景设置');
  React.act(() => { active = 'en'; for (const fn of notify) fn(); });
  expect(div.textContent).toBe('Draft 1');
  expect(app.label('settings.section')).toBe('Background');
  expect(app.label('sidebar.panellist')).toBe('Background settings');
  expect(app.slots.get('settings.section')).toBe(section);
  React.act(() => off());
  expect(unregister).toHaveBeenCalledOnce();
  expect(notify.size).toBe(0);
});

it('tracks a late locale provider through unload and reactivation without replacing list entries', () => {
  const app = host();
  let provide!: Parameters<NonNullable<ClientContext['inject']>>[1];
  app.ctx.inject = ([name], apply) => { if (name === 'locale') provide = apply; };
  const stop = app.install();
  const section = app.slots.get('settings.section');
  const release = vi.fn();
  const unsubscribe = vi.fn();
  let dict!: Dictionaries;
  const locale: Scope['locale'] = {
    bind: () => key => dict.en[key],
    getSnapshot: () => ({ active: 'en' }),
    subscribe: () => unsubscribe,
    register(_namespace, dictionaries) {
      dict = dictionaries;
      expect(app.label('sidebar.panellist')).toBe('Background settings');
      return release;
    },
  };
  expect(app.label('settings.section')).toBe('背景');
  const unload = provide({ locale });
  expect(app.label('settings.section')).toBe('Background');
  unload?.();
  expect(app.label('settings.section')).toBe('背景');
  provide({ locale });
  expect(app.label('settings.section')).toBe('Background');
  expect(app.slots.get('settings.section')).toBe(section);
  stop();
  expect(unsubscribe).toHaveBeenCalledTimes(2);
  expect(release).toHaveBeenCalledTimes(2);
});

it('contributes editable shortcuts without default bindings and unregisters both', () => {
  const commands: Shortcut[] = [];
  const app = host({ shortcuts: { register(command) {
    commands.push(command);
    return () => commands.splice(commands.indexOf(command), 1);
  } } });
  const off = app.install();
  expect(commands.map(c => c.id)).toEqual(['dsh-background.toggle', 'dsh-background.next']);
  for (const command of commands) {
    expect(command.defaults).toEqual({});
    expect(command.label()).toMatch(/背景/);
    expect(command.resolve({ modal: 'settings' }).status).toBe('blocked');
    const resolution = command.resolve({ modal: null });
    expect(resolution.status).toBe('handled');
    if (resolution.status === 'handled') resolution.run();
  }
  expect(app.actions.toggle).toHaveBeenCalledOnce();
  expect(app.actions.next).toHaveBeenCalledOnce();
  off();
  expect(commands).toHaveLength(0);
});

it('provides a client-only /bg popup, re-reads playback state, and dismisses on unload', async () => {
  const selectPanel = vi.fn(), dismiss = vi.fn(), unregister = vi.fn();
  let command!: Command;
  const app = host({
    commandUi: { register(entry) { command = entry; return unregister; }, dismiss },
    layout: { selectPanel },
  }, false);
  const off = app.install();
  expect(command.name).toBe('bg');
  expect(command.available()).toBe(true);
  expect(command.ui.kind).toBe('popupSelect');
  const options = await command.ui.options();
  expect(options.map(o => o.label)).toEqual(['打开背景设置', '隐藏背景', '下一张背景', '暂停轮播']);
  for (const option of options) command.ui.onSelect(option);
  expect(selectPanel).toHaveBeenCalledWith('dsh-background');
  expect(app.actions.toggle).toHaveBeenCalledOnce();
  expect(app.actions.next).toHaveBeenCalledOnce();
  expect(app.actions.togglePause).toHaveBeenCalledOnce();
  app.actions.isHidden.mockReturnValue(true);
  app.actions.isPaused.mockReturnValue(true);
  expect((await command.ui.options()).map(o => o.label)).toEqual(['打开背景设置', '显示背景', '下一张背景', '恢复轮播']);
  off();
  expect(dismiss).toHaveBeenCalledWith('bg');
  expect(unregister).toHaveBeenCalledOnce();
  expect(command.available()).toBe(false);
  command.ui.onSelect(options[2]);
  expect(app.actions.next).toHaveBeenCalledOnce();
});

it('keeps /bg playback available without layout and discovers navigation when it arrives', async () => {
  let command!: Command;
  const services: Scope = { commandUi: { register(entry) { command = entry; return vi.fn(); } } };
  const app = host(services);
  app.install();
  const options = await command.ui.options();
  expect(options.map(o => o.id)).toEqual(['toggle', 'next', 'pause']);
  command.ui.onSelect(options[1]);
  expect(app.actions.next).toHaveBeenCalledOnce();
  services.layout = { selectPanel: vi.fn() };
  const [open] = await command.ui.options();
  expect(open.id).toBe('settings');
  delete services.layout;
  expect(() => command.ui.onSelect(open)).not.toThrow();
});

it('keeps core slots and Chinese text after optional Cordis child scopes fail', () => {
  const app = host();
  const children = new Map<string, Parameters<NonNullable<ClientContext['inject']>>[1]>();
  app.ctx.inject = ([name], apply) => {
    children.set(name, apply);
    return { dispose() { children.delete(name); } };
  };
  let language!: Language;
  const stop = app.install(lang => { language = lang; return () => null; });
  const original = [...app.slots.values()];
  const rollback = vi.fn();
  // Cordis owns each child failure independently of the parent installation.
  expect(() => children.get('locale')!({ locale: {
    getSnapshot: () => ({ active: 'en' }), bind: () => key => key,
    register() { throw new Error('duplicate namespace'); }, subscribe: vi.fn(),
  } })).toThrow('duplicate namespace');
  expect(language.getSnapshot()).toBe('zh');
  expect(language.t('ui.draft', { name: 'A' })).toBe('草稿 A');
  expect(app.label('settings.section')).toBe('背景');
  expect(app.label('sidebar.panellist')).toBe('背景设置');
  expect(() => children.get('shortcuts')!({ shortcuts: { register(command) {
    if (command.id.endsWith('.next')) throw new Error('duplicate shortcut');
    return rollback;
  } } })).toThrow('duplicate shortcut');
  expect(rollback).toHaveBeenCalledOnce();
  expect(() => children.get('commandUi')!({ commandUi: {
    register() { throw new Error('duplicate /bg'); },
  } })).toThrow('duplicate /bg');
  expect([...app.slots.values()]).toEqual(original);
  expect(app.slots.size).toBe(5);
  app.showSidebar(false);
  expect(app.slots.has('sidebar.panellist')).toBe(false);
  stop();
  expect(children.size + app.slots.size + app.injections.size + app.listeners.size).toBe(0);
});

it('rolls back installation if a synchronous adapter propagates registration failure to the parent', () => {
  const rollback = vi.fn();
  const app = host({ shortcuts: { register(command) {
    if (command.id.endsWith('.next')) throw new Error('duplicate');
    return rollback;
  } } });
  expect(() => app.install()).toThrow('duplicate');
  expect(rollback).toHaveBeenCalledOnce();
  expect(app.slots.size + app.injections.size + app.listeners.size).toBe(0);
  expect(document.querySelector('[data-dsh-background-settings-icon-style]')).toBeNull();
});

it('patches only legacy navigation SVGs, without rescanning the document on chat mutations', async () => {
  const observe = vi.spyOn(MutationObserver.prototype, 'observe');
  const off = mountSettingsIcon(document, 'icon.png', '背景');
  cleanups.push(off);
  expect(observe).toHaveBeenCalledWith(document.body, { childList: true, subtree: true });
  const query = vi.spyOn(document, 'querySelectorAll');
  document.body.innerHTML = `<main>text</main><div data-shortcut-modal="settings"><nav>
    <button><svg width="18" height="20"></svg><span>背景</span></button>
    <button><svg></svg>Other</button>
    <button><span data-slot="settings.section.icon"></span><svg></svg>Background</button>
  </nav></div>`;
  await Promise.resolve();
  const nav = document.querySelector('nav')!;
  expect(nav.querySelectorAll('img')).toHaveLength(1);
  const image = nav.querySelector('img')!;
  expect(image).toMatchObject({ alt: '', width: 18, height: 20 });
  expect(image.nextElementSibling?.tagName).toBe('svg');
  document.querySelector('main')!.firstChild!.textContent = 'stream';
  nav.insertAdjacentHTML('beforeend', '<button><svg></svg>背景 / Background</button>');
  await Promise.resolve();
  expect(nav.querySelectorAll('img')).toHaveLength(1);
  expect(query).not.toHaveBeenCalled();
  off();
  expect(nav.querySelector('img')).toBeNull();
  expect(nav.querySelectorAll('svg')).toHaveLength(4);
  expect(document.querySelector('[data-dsh-background-settings-icon-style]')).toBeNull();
});

it('skips ambiguous navigation labels and rechecks localized text and native icons in place', async () => {
  document.body.innerHTML = `<div data-shortcut-modal="settings"><nav>
    <button><svg></svg><span>Background</span></button>
    <button><svg></svg><span>Background</span></button>
    <button><svg></svg>背景 / Background</button>
  </nav></div>`;
  const nav = document.querySelector('nav')!;
  let label = 'Background';
  const off = mountSettingsIcon(document, 'icon.png', () => label);
  cleanups.push(off);
  expect(nav.querySelector('img')).toBeNull();
  const [ours, other] = nav.querySelectorAll('button');
  const otherText = other.querySelector('span')!.firstChild!;
  otherText.nodeValue = 'Other';
  await Promise.resolve();
  expect(ours.querySelector('img')).not.toBeNull();
  otherText.nodeValue = 'Background';
  await Promise.resolve();
  expect(nav.querySelector('img')).toBeNull();
  label = '背景';
  ours.querySelector('span')!.firstChild!.nodeValue = label;
  await Promise.resolve();
  expect(ours.querySelector('img')).not.toBeNull();
  expect(other.querySelector('img')).toBeNull();
  ours.insertAdjacentHTML('afterbegin', '<span data-slot="settings.section.icon"></span>');
  await Promise.resolve();
  expect(nav.querySelector('img')).toBeNull();
});

it('removes detached icons and cleans up a reused settings modal on disposal', async () => {
  const app = host();
  const modal = document.createElement('div');
  modal.dataset.shortcutModal = 'settings';
  modal.innerHTML = `<nav>
    <button><svg></svg>背景 / Background</button>
    <button><svg></svg>背景</button>
  </nav>`;
  document.body.append(modal);
  const off = app.install();
  expect(modal.querySelectorAll('img')).toHaveLength(1);
  const button = modal.querySelector('button')!;
  expect(button.querySelector('img')).not.toBeNull();
  modal.remove();
  await Promise.resolve();
  expect(modal.querySelector('img')).toBeNull();
  document.body.append(modal);
  await Promise.resolve();
  expect(button.querySelector('img')).not.toBeNull();
  off();
  expect(modal.querySelector('img')).toBeNull();
});
