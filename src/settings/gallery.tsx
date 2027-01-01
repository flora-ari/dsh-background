import { normalizeConfig, type ImageStyle, type RegionConfig, type RegionName } from '../config.js';
import type { ImageLease, SettingsSession } from '../ports.js';
import type { createControls, LightboxProps } from './controls.js';
import type { Draft } from './draft.js';
import type { Translate } from './messages.js';

function reorder({ images, styles }: RegionConfig, from: number, to?: number) {
  const rows = images.map((source, i) => ({ source, style: styles[i] }));
  const [row] = rows.splice(from, 1);
  if (to !== undefined) rows.splice(to, 0, row!);
  // A short styles array means inherited defaults, not missing image rows.
  const reordered: ImageStyle[] = [];
  rows.forEach(({ style }, i) => {
    if (style) {
      while (reordered.length < i) reordered.push({});
      reordered.push(style);
    }
  });
  return { images: rows.map(item => item.source), styles: reordered };
}

type GalleryProps = { editor: Draft; region: RegionName; compress: boolean; setCompress(next: boolean): void };
type RowProps = {
  session: SettingsSession; config: RegionConfig; index: number; select(): void;
  update(patch: Partial<RegionConfig>): void;
  preview(opener: HTMLButtonElement): void;
  children?: React.ReactNode;
};

export function createGallery(React: typeof import('react'), controls: ReturnType<typeof createControls>, t: Translate) {
  const { Button, Input, Slider, Layout, Toggle } = controls;

  function NativeLightbox({ src, alt, labels, onClose, opener }: LightboxProps & { opener: HTMLButtonElement }) {
    const dialog = React.useRef<HTMLDialogElement>(null);
    React.useEffect(() => {
      const node = dialog.current!;
      const view = node.ownerDocument.defaultView!;
      function handleKey(event: KeyboardEvent) {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
      view.addEventListener('keydown', handleKey, true);
      if (node.showModal) node.showModal();
      else node.open = true;
      node.querySelector('button')?.focus();
      return () => {
        view.removeEventListener('keydown', handleKey, true);
        node.close?.();
        if (opener.isConnected) opener.focus({ preventScroll: true });
      };
    }, [onClose, opener]);
    return <dialog ref={dialog} className="bg-lightbox" aria-label={labels.dialog}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <img src={src} alt={alt} />
      <Button onClick={onClose}>{labels.close}</Button>
    </dialog>;
  }

  function useImage(session: SettingsSession, source: string, thumbnail: boolean) {
    const [url, setUrl] = React.useState<string | null>();
    React.useEffect(() => {
      let current = true;
      let lease: ImageLease | undefined;
      session.acquire(source, thumbnail).then(image => {
        if (!current) return image.release();
        lease = image;
        setUrl(image.url);
      }, () => { if (current) setUrl(null); });
      return () => { current = false; lease?.release(); };
    }, [session, source, thumbnail]);
    return url;
  }

  function Original({ session, source, opener, index, onClose }: {
    session: SettingsSession; source: string; opener: HTMLButtonElement; index: number; onClose(): void;
  }) {
    const src = useImage(session, source, false);
    if (src === null) return <p className="bg-error" role="alert">{t(/^https?:/i.test(source) ? 'remoteFailed' : 'failed')}</p>;
    if (!src) return null;
    const props = { src, alt: t('image', { index: index + 1 }), labels: { dialog: t('preview'), close: t('close') }, onClose };
    return controls.ImageLightbox ? <controls.ImageLightbox {...props} /> : <NativeLightbox {...props} opener={opener} />;
  }

  function ImageRow({ session, config, index, update, select, preview, children }: RowProps) {
    const source = config.images[index]!;
    const style = config.styles[index] ?? {};
    const remote = /^https?:/i.test(source);
    const title = remote ? source : t('localImage', { index: index + 1 });
    const alt = t('image', { index: index + 1 });
    const [layoutKey, resetLayout] = React.useReducer(n => n + 1, 0);
    const [editing, setEditing] = React.useState(false);
    const [broken, setBroken] = React.useState(false);
    const thumbnail = useImage(session, source, true);
    const failed = React.useSyncExternalStore(
      React.useCallback(listener => session.subscribeFailures(listener), [session]),
      () => session.failed(source),
    );
    const prefix = `styles[${index}].`;
    const overridden = Object.keys(style).length > 0;
    function setStyle(value: ImageStyle) {
      const styles = [...config.styles];
      while (styles.length < index) styles.push({});
      styles[index] = value;
      update({ styles });
    }
    return <div className="bg-image" role="group" aria-label={alt}>
      <div className="bg-row">
        <button className="bg-thumb" type="button" onClick={e => preview(e.currentTarget)} aria-label={t('preview')}>
          {thumbnail ? <img src={thumbnail} alt={alt} loading="lazy" referrerPolicy="no-referrer"
            onError={() => setBroken(true)} onLoad={() => setBroken(false)} /> : alt}
        </button>
        <span className="bg-source" title={title}>{title}</span>
        <div className="bg-row">
          <Button size="sm" variant="outline" onClick={select}>{t('select')}</Button>
          <Button size="sm" disabled={index === 0} onClick={() => update(reorder(config, index, index - 1))}>{t('up')}</Button>
          <Button size="sm" disabled={index === config.images.length - 1} onClick={() => update(reorder(config, index, index + 1))}>{t('down')}</Button>
          <Button size="sm" onClick={() => update(reorder(config, index))}>{t('remove')}</Button>
        </div>
      </div>
      {(failed || broken || thumbnail === null) &&
        <p className="bg-error">{t(remote ? 'remoteFailed' : 'failed')}</p>}
      {children}
      <details onToggle={event => setEditing(event.currentTarget.open)}>
        <summary>{t('style')}{overridden && <span className="bg-muted"> · {t('override')}</span>}</summary>
        {editing && <>
          <div className="bg-grid">
            {(['opacity', 'blur'] as const).map(field => <Slider key={field} prefix={prefix} field={field}
              value={style[field] ?? config[field]} onChange={value => setStyle({ ...style, [field]: value })} />)}
            <Layout key={layoutKey} kind="image" prefix={prefix} value={{ size: style.size ?? config.size, position: style.position ?? config.position }}
              onChange={patch => setStyle({ ...style, ...patch })} />
          </div>
          <Button size="sm" disabled={!overridden} onClick={() => { resetLayout(); setStyle({}); }}>{t('resetStyle')}</Button>
        </>}
      </details>
    </div>;
  }

  return function Gallery({ editor, region, compress, setCompress }: GalleryProps) {
    const { draft, session, change, run, report } = editor;
    const config = draft[region];
    const [url, setUrl] = React.useState('');
    const [preview, setPreview] = React.useState<{ index: number; opener: HTMLButtonElement; attempt: number }>();
    const close = React.useCallback(() => setPreview(undefined), []);
    const counts = new Map<string, number>();
    function update(patch: Partial<RegionConfig>) {
      if (patch.images) close();
      change({ ...draft, [region]: { ...config, ...patch } });
    }
    function append(sources: string[]) {
      return normalizeConfig({ ...draft, [region]: { ...config, images: [...config.images, ...sources] } });
    }
    function add() {
      if (!/^https?:\/\//i.test(url.trim())) return report(t('addressHint'));
      try {
        change(append([url]), { key: 'added' });
        setUrl('');
      } catch (error) { report(error); }
    }
    function importFiles(files: File[]) {
      if (!files.length) return;
      const invalid = files.find(file => !file.type.startsWith('image/'));
      if (invalid) return report(t('notImage', { file: invalid.name }));
      void run(async signal => {
        const sources: string[] = [];
        for (const file of files) {
          signal.throwIfAborted();
          sources.push(await session.importImage(file, compress));
        }
        return append(sources);
      }, next => change(next, { key: 'imported', params: { count: files.length } }));
    }
    return <section className="bg-block">
      <h3>{t('images', { count: config.images.length })}</h3>
      <div className="bg-row bg-url">
        <Input type="url" aria-label={t('address')} placeholder="https://example.com/background.jpg" value={url}
          onChange={e => setUrl(e.target.value)} onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(); }
          }} />
        <Button variant="outline" onClick={add}>{t('add')}</Button>
      </div>
      <div className="bg-row">
        <label className="bg-field">{t('import')}
          <input type="file" accept="image/*" multiple onChange={e => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            importFiles(files);
          }} />
        </label>
        <Toggle label={t('compress')} checked={compress} onChange={setCompress} />
      </div>
      {config.images.map((source, index) => {
        const count = counts.get(source) ?? 0;
        counts.set(source, count + 1);
        return <ImageRow key={`${count}:${source}`} session={session} config={config} index={index}
          update={update} select={() => session.select(region, index)}
          preview={opener => setPreview(previous => ({ index, opener, attempt: (previous?.attempt ?? 0) + 1 }))}>
          {preview?.index === index && <Original key={preview.attempt} session={session} source={source}
            opener={preview.opener} index={index} onClose={close} />}
        </ImageRow>;
      })}
    </section>;
  };
}
