import { ConfigValidationError, createDefaultConfig, normalizeConfig, type BackgroundConfig } from '../config.js';
import type { SettingsSession } from '../ports.js';
import type { MessageKey, Translate } from './messages.js';

type Notice = { key: MessageKey; params?: Record<string, string | number>; error?: boolean };
function failure(cause: unknown, key: MessageKey = 'error'): Notice {
  let error = cause instanceof Error ? cause.message : String(cause);
  if (cause instanceof ConfigValidationError) {
    key = 'invalid';
    error = cause.issues.join('\n');
  } else if (cause instanceof SyntaxError) key = 'invalidJson';
  return { key, params: { error }, error: true };
}

export function useDraft(React: typeof import('react'), createSession: () => SettingsSession, t: Translate) {
  const [session] = React.useState(createSession);
  const [{ config: draft, error }, setSnapshot] = React.useState(() => session.load());
  const setDraft = (config: BackgroundConfig) => setSnapshot({ config });
  const [revision, resetFields] = React.useReducer(n => n + 1, 0);
  const [notice, setNotice] = React.useState<Notice | undefined>(() => error ? failure(error, 'readError') : undefined);
  const [busy, setBusy] = React.useState(false);
  const task = React.useRef<AbortController>();
  const downloads = React.useRef(new Map<string, number>());

  React.useEffect(() => {
    const active = downloads.current;
    const unsubscribe = session.subscribe(config => {
      task.current?.abort();
      setBusy(false);
      setSnapshot({ config });
      resetFields();
      setNotice(undefined);
    });
    return () => {
      unsubscribe();
      task.current?.abort();
      for (const [url, timer] of active) {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      active.clear();
      session.cancel();
    };
  }, [session]);

  function change(next: BackgroundConfig, message?: Notice) {
    // Keep incomplete inputs editable without sending invalid CSS or timers to the renderer.
    setDraft(next);
    try {
      session.preview(normalizeConfig(next));
      setNotice(message);
    } catch (error) { setNotice(failure(error)); }
  }

  function save() {
    try {
      const config = normalizeConfig(draft);
      session.save(config);
      setDraft(config);
      setNotice({ key: 'saved' });
    } catch (error) { setNotice(failure(error, 'saveError')); }
  }

  function cancel() {
    task.current?.abort();
    setBusy(false);
    session.cancel();
    const saved = session.load();
    setDraft(saved.config);
    resetFields();
    setNotice(saved.error ? failure(saved.error, 'readError') : { key: 'cancelled' });
  }

  async function run<T>(work: (signal: AbortSignal) => Promise<T>, complete: (result: T) => void) {
    task.current?.abort();
    const { signal } = task.current = new AbortController();
    setBusy(true);
    setNotice({ key: 'busy' });
    try {
      const result = await work(signal);
      if (!signal.aborted) complete(result);
    } catch (error) {
      if (!signal.aborted) setNotice(failure(error));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  function loadJson(input: File | string) {
    return run(async signal => {
      const json = typeof input === 'string' ? input : await input.text();
      signal.throwIfAborted();
      return session.migrate(normalizeConfig(JSON.parse(json)));
    }, config => {
      resetFields();
      change(config, { key: 'jsonLoaded' });
    });
  }

  function download(doc: Document, inline: boolean) {
    return run(async () => {
      const config = normalizeConfig(draft);
      return inline ? session.inline(config) : config;
    }, config => {
      const link = doc.createElement('a');
      const data = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(data);
      link.href = url;
      link.download = 'dsh-background.json';
      downloads.current.set(url, window.setTimeout(() => {
        downloads.current.delete(url);
        URL.revokeObjectURL(url);
      }, 1000));
      link.click();
      setNotice({ key: 'exported' });
    });
  }

  function reset() {
    resetFields();
    change(createDefaultConfig(), { key: 'resetDone' });
  }

  return {
    session, draft, revision, busy, change, run, save, cancel, reset, download, loadJson,
    report: (error: unknown) => setNotice(failure(error)),
    message: notice && t(notice.key, notice.params), isError: notice?.error,
  };
}

export type Draft = ReturnType<typeof useDraft>;
