import { createControls, type SettingsPrimitives } from './controls.js';
import { createGallery } from './gallery.js';
import { css } from './css.js';
import { useDraft, type Draft } from './draft.js';
import type { Translate } from './messages.js';
import { createDefaultConfig, REGION_NAMES, type RegionConfig, type RegionName } from '../config.js';
import type { Language, SettingsSession } from '../ports.js';

export function createSettingsPanel(
  React: typeof import('react'),
  primitives: SettingsPrimitives,
  language: Language,
  createSession: () => SettingsSession,
): React.ComponentType {
  const t: Translate = (key, params) => language.t(`ui.${key}`, params);
  const subscribe = (listener: () => void) => language.subscribe(listener);
  const getLanguage = () => language.getSnapshot();
  const controls = createControls(React, primitives, t);
  const { Button, Toggle, Layout, Slider } = controls;
  const Gallery = createGallery(React, controls, t);

  function Advanced({ editor }: { editor: Draft }) {
    const [inline, setInline] = React.useState(false);
    const [open, setOpen] = React.useState(false);
    const [edited, setEdited] = React.useState<string>();
    const json = edited ?? (open ? JSON.stringify(editor.draft, null, 2) : '');
    return <details className="bg-block" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>{t('advanced')}</summary>
      <p className="bg-muted">{t('jsonHint')}</p>
      <textarea aria-label={t('json')} spellCheck={false} value={json} onChange={e => setEdited(e.target.value)} />
      <div className="bg-row">
        <Button variant="outline" onClick={() => editor.loadJson(json)}>{t('loadJson')}</Button>
        <Button variant="outline" onClick={e => editor.download(e.currentTarget.ownerDocument, inline)}>{t('export')}</Button>
        <Toggle label={t('inline')} checked={inline} onChange={setInline} />
      </div>
      <label className="bg-field">{t('importJson')}
        <input type="file" accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void editor.loadJson(file);
        }} />
      </label>
    </details>;
  }

  function Region({ editor, region }: { editor: Draft; region: RegionName }) {
    const { draft, change } = editor;
    const config = draft[region];
    const [rightKey, resetRight] = React.useReducer(n => n + 1, 0);
    function update(patch: Partial<RegionConfig>) {
      change({ ...draft, [region]: { ...config, ...patch } });
    }
    return <section className="bg-block" aria-label={t(region)}>
      <div className="bg-row">
        <Toggle label={t('regionEnabled')} checked={config.enabled} onChange={enabled => update({ enabled })} />
        <Toggle label={t('random')} checked={config.random} onChange={random => update({ random })} />
      </div>
      <div className="bg-grid">
        {(['opacity', 'interval', 'blur', 'transition'] as const).map(field =>
          <Slider key={field} field={field} value={config[field]} onChange={value => update({ [field]: value })} />)}
        <Layout kind={region === 'sidebar' ? 'left' : 'region'} value={config} onChange={update} />
      </div>
      {region === 'sidebar' && <>
        <div className="bg-row">
          <h3>{t('rightLayout')}</h3>
          <Button size="sm" variant="outline" onClick={() => {
            resetRight();
            change({ ...draft, sidebar: { ...draft.sidebar, right: createDefaultConfig().sidebar.right } }, { key: 'resetRightDone' });
          }}>{t('resetRight')}</Button>
        </div>
        <p className="bg-muted">{t('rightHint')}</p>
        <div className="bg-grid">
          <Layout key={rightKey} kind="right" prefix="right." value={draft.sidebar.right} onChange={patch =>
            change({ ...draft, sidebar: { ...draft.sidebar, right: { ...draft.sidebar.right, ...patch } } })} />
        </div>
      </>}
    </section>;
  }

  return function SettingsPanel() {
    React.useSyncExternalStore(subscribe, getLanguage, getLanguage);
    const editor = useDraft(React, createSession, t);
    const { draft, session, change, busy, revision } = editor;
    const [region, setRegion] = React.useState<RegionName>('chat');
    const [compress, setCompress] = React.useState(false);
    React.useEffect(() => session.focus(region), [session, region]);
    return <section className="dsh-bg-settings" aria-label={t('title')}>
      <style>{css}</style>
      <h2>{t('title')}</h2>
      <p className="bg-muted">{t('hint')}</p>
      <fieldset disabled={busy} aria-busy={busy}>
        <div className="bg-row">
          <Toggle label={t('enabled')} checked={draft.enabled} onChange={enabled => change({ ...draft, enabled })} />
          <Toggle label={t('entry')} checked={draft.showSidebarEntry} onChange={showSidebarEntry => change({ ...draft, showSidebarEntry })} />
        </div>
        <div className="bg-tabs bg-row" role="group" aria-label={t('regions')}>
          {REGION_NAMES.map(name => <Button key={name} data-region={name} aria-pressed={region === name}
            variant={region === name ? 'primary' : 'ghost'} onClick={() => setRegion(name)}>{t(name)}</Button>)}
        </div>
        <Region key={`region-${revision}-${region}`} editor={editor} region={region} />
        <Gallery key={`gallery-${revision}-${region}`} editor={editor} region={region} compress={compress} setCompress={setCompress} />
        <Advanced key={revision} editor={editor} />
      </fieldset>
      <div className="bg-footer">
        <p role="status" aria-live="polite" className={editor.isError ? 'bg-error' : 'bg-muted'}>{editor.message}</p>
        <div className="bg-row">
          <Button className="bg-primary" variant="primary" disabled={busy} onClick={editor.save}>{t('save')}</Button>
          <Button variant="outline" onClick={editor.cancel}>{t('cancel')}</Button>
          <Button disabled={busy} onClick={editor.reset}>{t('reset')}</Button>
        </div>
      </div>
    </section>;
  };
}
