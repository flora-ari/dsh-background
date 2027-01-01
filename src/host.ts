import type { ComponentType } from 'react';
import type { BackgroundConfig } from './config.js';
import type { Dictionaries, HostActions, Language } from './ports.js';
import { mountSettingsIcon } from './settings-icon.js';

const ID = 'dsh-background';
type Dispose = () => void;
type Label = string | (() => string);
type IconProps = { size: number; active: boolean };
type Slot =
  | { name: 'main' | 'plugins.bundle.config'; key: string }
  | { name: 'settings.section' | 'sidebar.panellist'; id: string; order: number; label: Label }
  | { name: 'settings.section.icon'; id: string };

interface Shortcut {
  id: string;
  label(): string;
  aliases: string[];
  defaults: Record<string, never>;
  regions: ('page' | 'editable')[];
  modals: string[];
  resolve(context: { modal: string | null }): { status: 'handled'; run(): void } | { status: 'blocked'; reason: string };
}

interface Command {
  name: string;
  label(): string;
  description(): string;
  available(): boolean;
  ui: {
    kind: 'popupSelect';
    options(): Promise<{ id: string; label: string }[]>;
    onSelect(option: { id: string }): void;
  };
}

interface Services {
  locale: {
    register(namespace: string, dictionaries: Dictionaries): Dispose;
    bind(namespace: string): Language['t'];
    getSnapshot(): { active: string };
    subscribe(listener: () => void): Dispose;
  };
  shortcuts: { register(command: Shortcut): Dispose };
  commandUi: { register(command: Command): Dispose; dismiss?(name: string): void };
  layout: { selectPanel(id: string): void };
}

interface Scope extends Partial<Services> {
  get?<K extends keyof Services>(name: K): Scope[K];
}

/** Structural subset of the client Cordis context; only slots are mandatory. */
export interface ClientContext {
  effect(effect: () => Dispose, label?: string): Dispose;
  inject?(names: (keyof Services)[], apply: (scope: Scope) => Dispose | void): { dispose(): void } | Dispose | void;
  slots: {
    inject(name: Slot['name'], effect: () => Dispose): Dispose;
    register(options: Slot, component: ComponentType | ComponentType<IconProps>): Dispose;
  };
}

const labels = {
  zh: {
    section: '背景', sidebar: '背景设置', toggle: '显示或隐藏背景', next: '下一张背景',
    description: '打开设置、切换背景或控制轮播', open: '打开背景设置',
    hide: '隐藏背景', show: '显示背景', pause: '暂停轮播', resume: '恢复轮播',
  },
  en: {
    section: 'Background', sidebar: 'Background settings', toggle: 'Toggle background visibility', next: 'Next background',
    description: 'Open settings, switch backgrounds or control the slideshow', open: 'Open background settings',
    hide: 'Hide background', show: 'Show background', pause: 'Pause slideshow', resume: 'Resume slideshow',
  },
};

function optional<K extends keyof Services>(
  ctx: ClientContext, name: K, attach: (service: NonNullable<Scope[K]>, scope: Scope) => Dispose,
): Dispose {
  let detach: Dispose | undefined;
  const owner = ctx.inject?.([name], scope => {
    const service = scope.get?.(name) ?? scope[name];
    if (!service) return;
    const off = attach(service, scope);
    // Cordis collects the return value on each service replacement. An older
    // adapter may instead just run the callback and return no owner.
    const release = () => {
      if (detach !== release) return;
      detach = undefined;
      off();
    };
    detach = release;
    return release;
  });
  return () => {
    if (typeof owner === 'function') owner();
    else owner?.dispose();
    detach?.();
  };
}

function createLanguage(messages: Dictionaries) {
  const dictionaries: Dictionaries = {
    zh: { ...messages.zh, ...labels.zh },
    en: { ...messages.en, ...labels.en },
  };
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };
  let current: Services['locale'] | undefined;
  let translate: Language['t'] | undefined;
  const language: Language = {
    getSnapshot: () => current?.getSnapshot().active ?? 'zh',
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    t(key, params) {
      if (translate) return translate(key, params);
      const text = dictionaries.zh[key] ?? key;
      return text.replace(/\{(\w+)\}/g, (match, name) => String(params?.[name] ?? match));
    },
  };
  function attach(locale: Services['locale']) {
    let unregister: Dispose | undefined;
    let unsubscribe: Dispose | undefined;
    const reset = () => {
      translate = undefined;
      current = undefined;
      unsubscribe?.();
      unregister?.();
      notify();
    };
    try {
      // Registration publishes synchronously: list owners can read labels during register().
      translate = locale.bind(ID);
      current = locale;
      unregister = locale.register(ID, dictionaries);
      unsubscribe = locale.subscribe(notify);
      notify();
      return reset;
    } catch (error) {
      reset();
      throw error;
    }
  }
  return { language, attach };
}

function installShortcuts(shortcuts: Services['shortcuts'], actions: HostActions, t: Language['t']): Dispose {
  const register = (name: 'toggle' | 'next') => shortcuts.register({
    id: `${ID}.${name}`,
    label: () => t(name),
    aliases: ['background', 'wallpaper', '背景', name],
    defaults: {},
    regions: ['page', 'editable'],
    modals: [],
    resolve: ({ modal }) => modal != null
      ? { status: 'blocked', reason: 'modal' }
      : { status: 'handled', run: () => actions[name]() },
  });
  const toggle = register('toggle');
  try {
    const next = register('next');
    return () => { next(); toggle(); };
  } catch (error) {
    toggle();
    throw error;
  }
}

function installCommand(commands: Services['commandUi'], scope: Scope, actions: HostActions, t: Language['t']): Dispose {
  const layout = () => scope.get ? scope.get('layout') : scope.layout;
  let active = true;
  const unregister = commands.register({
    name: 'bg',
    label: () => t('section'),
    description: () => t('description'),
    available: () => active,
    ui: {
      kind: 'popupSelect',
      options: async () => [
        ...(layout() ? [{ id: 'settings', label: t('open') }] : []),
        { id: 'toggle', label: t(actions.isHidden() ? 'show' : 'hide') },
        { id: 'next', label: t('next') },
        { id: 'pause', label: t(actions.isPaused() ? 'resume' : 'pause') },
      ],
      onSelect({ id }) {
        if (!active) return;
        switch (id) {
          case 'settings': layout()?.selectPanel(ID); break;
          case 'toggle': actions.toggle(); break;
          case 'next': actions.next(); break;
          case 'pause': actions.togglePause(); break;
        }
      },
    },
  });
  return () => {
    active = false;
    commands.dismiss?.('bg');
    unregister();
  };
}

export function installHost(
  ctx: ClientContext,
  React: typeof import('react'),
  icon: string,
  actions: HostActions,
  messages: Dictionaries,
  createPanel: (language: Language) => ComponentType,
): Dispose {
  const { language, attach } = createLanguage(messages);
  const { t } = language;
  const label = (key: string, fallback = t(key)): Label => ctx.inject ? () => t(key) : fallback;
  const Panel = createPanel(language);
  function BackgroundIcon({ size }: IconProps) {
    return React.createElement('img', {
      src: icon, alt: '', 'aria-hidden': true, draggable: false, width: size, height: size,
      style: { display: 'block', objectFit: 'contain' },
    });
  }
  function BackgroundSettings() {
    return React.createElement('div', {
      style: { height: '100%', minHeight: 0, overflow: 'auto' },
      'data-dsh-background-settings': '',
    }, React.createElement(Panel));
  }
  function BackgroundPage() {
    return React.createElement('div', {
      style: {
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        height: '100%', minHeight: 0, minWidth: 0, overflow: 'auto',
        boxSizing: 'border-box', padding: '24px',
        paddingTop: document.documentElement.dataset.platform === 'darwin'
          ? 'calc(24px + var(--dsh-frame-top-clearance, 0px))' : '24px',
      },
      'data-dsh-background-settings': '',
    }, React.createElement(Panel));
  }

  const disposers: Dispose[] = [];
  const dispose = () => { while (disposers.length) disposers.pop()!(); };
  try {
    disposers.push(optional(ctx, 'locale', attach));
    disposers.push(ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: ID }, BackgroundPage)));
    disposers.push(ctx.slots.inject('sidebar.panellist', () => {
      let unregister: Dispose | undefined;
      const sync = ({ showSidebarEntry }: BackgroundConfig) => {
        if (showSidebarEntry) {
          unregister ??= ctx.slots.register({
            name: 'sidebar.panellist', id: ID, order: 20, label: label('sidebar'),
          }, BackgroundIcon);
        } else {
          unregister?.();
          unregister = undefined;
        }
      };
      sync(actions.load().config);
      const unsubscribe = actions.subscribe(sync);
      return () => { unsubscribe(); unregister?.(); };
    }));
    disposers.push(ctx.slots.inject('settings.section', () => {
      const sectionLabel = label('section', '背景 / Background');
      const unregister = ctx.slots.register({
        name: 'settings.section', id: ID, order: 35, label: sectionLabel,
      }, BackgroundSettings);
      const unmountIcon = mountSettingsIcon(document, icon, sectionLabel);
      return () => { unmountIcon(); unregister(); };
    }));
    disposers.push(ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
      name: 'settings.section.icon', id: ID,
    }, BackgroundIcon)));
    disposers.push(ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
      name: 'plugins.bundle.config', key: 'dsh-background-ari',
    }, BackgroundSettings)));
    disposers.push(optional(ctx, 'shortcuts', shortcuts => installShortcuts(shortcuts, actions, t)));
    disposers.push(optional(ctx, 'commandUi', (commands, scope) => installCommand(commands, scope, actions, t)));
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
