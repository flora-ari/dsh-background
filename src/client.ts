import backgroundIcon from '../asset/icon.png';
import { createApplication } from './application.js';
import { installHost, type ClientContext } from './host.js';
import { createSettingsPanel, settingsMessages } from './settings.js';

type Primitives = Parameters<typeof createSettingsPanel>[1];
interface PlatformRequire {
  (specifier: 'react'): typeof import('react');
  (specifier: '@deepseek-ai/dsh-client-ui-primitives'): Primitives;
}

declare global {
  interface Window {
    __ModuleLoader__: {
      load(module: {
        id: string;
        factory(require: PlatformRequire): { inject: string[]; apply(ctx: ClientContext): void };
      }): void;
    };
  }
}

window.__ModuleLoader__.load({
  id: 'dsh-background-ari',
  factory(require) {
    const React = require('react');
    let primitives: Primitives = {};
    try { primitives = require('@deepseek-ai/dsh-client-ui-primitives') ?? {}; }
    catch { /* Legacy module tables may only provide React. */ }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const app = createApplication(window);
          try {
            const uninstall = installHost(ctx, React, backgroundIcon, app.actions, settingsMessages,
              language => createSettingsPanel(React, primitives, language, app.createSession));
            return () => {
              try { uninstall(); } finally { app.dispose(); }
            };
          } catch (error) {
            app.dispose();
            throw error;
          }
        }, 'dsh-background: browser preferences, rendering and host integration');
      },
    };
  },
});
