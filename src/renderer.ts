import { REGION_NAMES, normalizeConfig, type BackgroundConfig, type RegionName } from './config.js';
import type { Playback, RenderOptions } from './ports.js';
import { createTitlebarBackgrounds, type TitlebarSource } from './titlebar.js';
import { createComposerBackgrounds, FLOATING_SURFACES } from './composer-background.js';
import { createPluginSurfaces, PLUGIN_SEAT } from './plugin-surfaces.js';
import { createCarousel, type ImageMount } from './render/carousel.js';
import { createSurfaces } from './render/surfaces.js';

export const DEFAULT_SELECTORS: Readonly<Record<RegionName, string>> = {
  fullscreen: '[data-dsh-background-region="fullscreen"], [data-slot="root"] > *',
  chat: '[data-dsh-background-region="chat"], [data-slot="main.conversation"] > *',
  sidebar: '[data-dsh-background-region="sidebar"], [data-slot="sidebar"] > *',
};

export interface BackgroundController extends Playback {
  update(config: BackgroundConfig): void;
  dispose(): void;
}

type Carousel = ReturnType<typeof createCarousel>;
const RIGHT = '[data-sidebar-right-panel][data-sidebar-right-session][data-sidebar-right-open]';
const PANE = '[data-dockkit-host="dock"] > [data-dockkit-pane], [data-dockkit-empty] > [data-dockkit-pane]';
const HIDDEN = '[hidden], [aria-hidden="true"]';
const HOST_ATTRIBUTES = ['data-slot', 'data-dsh-background-region', 'data-sidebar-right-panel', 'data-sidebar-right-session',
  'data-sidebar-right-open', 'data-dockkit-pane', 'data-dockkit-host', 'data-dockkit-empty'];
const FLOAT_ATTRIBUTES = ['data-shortcut-modal', 'data-composer-seat', 'data-composer-card', 'data-conversation-region',
  'data-trigger-menu', 'data-menu-material'];
const GEOMETRY_ATTRIBUTES = ['data-windows-titlebar', 'data-fullscreen', 'data-sidebar-collapsed'];
const PLUGIN_ATTRIBUTES = ['data-dsh-plugin', 'role', 'aria-selected', 'aria-pressed', 'contenteditable', 'data-testid'];
const IMPORTANT = '[style*="!"]';
const STRUCTURAL_CHILD = '[data-trajectory-scroll], #trajectory-detail-panel, [data-code-block-banner], [data-slot="main"], [data-slot="sidebar"]';
const enum Work { Geometry = 1, Inline = 2, Plugins = 4, Floating = 8, Mounts = 16, Projection = 32 }
let nextOwnerId = 0;

function enabled(config: BackgroundConfig, name: RegionName) {
  return config.enabled && config[name].enabled && config[name].images.length > 0;
}

function markHost(host: HTMLElement, marker: string, owner: string) {
  const original = host.getAttribute(marker);
  const computed = host.ownerDocument.defaultView!.getComputedStyle(host);
  const saved = new Map<string, [string, string]>();
  function apply(property: string, value: string) {
    saved.set(property, [host.style.getPropertyValue(property), host.style.getPropertyPriority(property)]);
    host.style.setProperty(property, value, 'important');
  }
  if (computed.position === 'static' || computed.position === '') apply('position', 'relative');
  if (computed.isolation !== 'isolate') apply('isolation', 'isolate');
  host.setAttribute(marker, owner);
  return () => {
    if (original === null || original === owner) host.removeAttribute(marker);
    else host.setAttribute(marker, original);
    for (const [property, [value, priority]] of saved) host.style.setProperty(property, value, priority);
  };
}

/** Mounts image-only layers; content opacity and pointer handling stay intact. */
export function mountBackgrounds(
  document: Document,
  initialConfig: BackgroundConfig,
  selectors: Partial<Record<RegionName, string>> = {},
  options: RenderOptions = {},
): BackgroundController {
  const window = document.defaultView!;
  if (!window) throw new Error('Backgrounds require a document attached to a browser window');
  const resolved = { ...DEFAULT_SELECTORS, ...selectors };
  const hostAttributes = new Set(HOST_ATTRIBUTES);
  for (const name of REGION_NAMES) {
    const selector = resolved[name];
    if (typeof selector !== 'string' || !selector.trim()) {
      throw new Error(`Invalid background selector for ${name}: expected a nonempty CSS selector`);
    }
    try { document.querySelector(selector); }
    catch { throw new Error(`Invalid background selector for ${name}: ${selector}`); }
    if (selector.includes('#')) hostAttributes.add('id');
    if (selectors[name]?.includes('.')) hostAttributes.add('class');
    for (const [, attribute] of selector.matchAll(/\[([\w-]+)/g)) hostAttributes.add(attribute);
  }
  let active: BackgroundController | undefined;
  let paused = false;
  let disposed = false;
  function update(input: BackgroundConfig) {
    if (disposed) throw new Error('Cannot update disposed background layers');
    const config = normalizeConfig(input);
    if (!REGION_NAMES.some(name => enabled(config, name))) {
      active?.dispose();
      active = undefined;
    } else if (active) active.update(config);
    else active = mountActive(document, config, resolved, hostAttributes, options, paused);
  }
  update(initialConfig);
  return {
    update,
    next(name) { active?.next(name); },
    select(name, index) { active?.select(name, index); },
    setPaused(value) { paused = value; active?.setPaused(value); },
    dispose() {
      disposed = true;
      active?.dispose();
      active = undefined;
    },
  };
}

function mountActive(
  document: Document,
  config: BackgroundConfig,
  resolved: Record<RegionName, string>,
  hostAttributes: Set<string>,
  options: RenderOptions,
  paused: boolean,
): BackgroundController {
  const window = document.defaultView!;
  const owner = `dsh-background-${++nextOwnerId}`;
  const hostSelector = [...Object.values(resolved), RIGHT, '[data-dockkit-pane]', '[data-shell-overlay]'].join(', ');
  const attributes = new Set([...hostAttributes, ...FLOAT_ATTRIBUTES, ...GEOMETRY_ATTRIBUTES, ...PLUGIN_ATTRIBUTES,
    'class', 'style', 'hidden', 'aria-hidden', 'data-shell-overlay', 'data-chat-node-key', 'data-context-injection-body',
    'data-system-prompt-body', 'data-variant', 'data-message-attachments', 'data-presented-file', 'data-read',
    'data-diff', 'data-terminal', 'data-search', 'data-web', 'data-code-block-banner', 'data-code-block-content',
    'data-trajectory-scroll', 'data-conversation-composer-overlay', 'id']);
  const watch: MutationObserverInit = { childList: true, subtree: true, attributeFilter: [...attributes] };
  let disposed = false;
  let frame: number | undefined;
  let dirty = 0;
  const inlineRoots = new Set<Element>();
  const surfaces = createSurfaces(document, owner);
  const plugins = createPluginSurfaces(document, owner, surfaces.restore);
  const titlebar = createTitlebarBackgrounds(document, owner, surfaces.style, queueGeometry);
  const composer = createComposerBackgrounds(document, owner, () => queue(Work.Projection));
  const restoreHosts = new Map<ImageMount, () => void>();
  const regions = new Map(REGION_NAMES.map(name => [name, player(name)]));
  const rightRegions = new Map<HTMLElement, Carousel>();

  function player(name: RegionName, right = false) {
    const carousel = createCarousel(window, config[name], right ? config.sidebar.right : undefined, mount => {
      titlebar.sync(mount);
      composer.sync(mount);
    }, options);
    carousel.setPaused(paused || document.hidden);
    return carousel;
  }

  function visibility() {
    for (const region of [...regions.values(), ...rightRegions.values()]) region.setPaused(paused || document.hidden);
  }

  function owned(node: Element) {
    return node.hasAttribute('data-dsh-background-owner');
  }

  function hosts(root: ParentNode, selector: string, visible = false) {
    const result = new Set<HTMLElement>();
    for (const node of root.querySelectorAll(selector)) {
      if (node instanceof window.HTMLElement && !owned(node) && (!visible || !node.closest(HIDDEN))) result.add(node);
    }
    return result;
  }

  function reconcile(region: Carousel, name: RegionName, desired: Set<HTMLElement>, right = false) {
    for (const mount of region.mounts.values()) {
      if (desired.has(mount.host) && mount.layer.parentElement === mount.host) continue;
      titlebar.remove(mount);
      mount.layer.remove();
      restoreHosts.get(mount)!();
      restoreHosts.delete(mount);
      region.detach(mount);
    }
    for (const host of desired) {
      if (region.mounts.has(host)) continue;
      const layer = document.createElement('div');
      layer.setAttribute('data-dsh-background-layer', name);
      layer.setAttribute('data-dsh-background-owner', owner);
      layer.setAttribute('aria-hidden', 'true');
      if (name === 'fullscreen') layer.style.position = 'fixed';
      if (name === 'sidebar') {
        // Keep the opaque theme matte outside the fading image planes, including transparent PNGs.
        layer.style.backgroundColor = 'var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base, Canvas))';
      }
      const planes: ImageMount['planes'] = [document.createElement('div'), document.createElement('div')];
      planes.forEach((plane, index) => {
        plane.setAttribute('data-dsh-background-plane', String(index));
        plane.setAttribute('data-dsh-background-owner', owner);
        plane.style.opacity = '0';
        layer.append(plane);
      });
      const mount = { host, layer, planes };
      restoreHosts.set(mount, markHost(host, `data-dsh-background-${right ? 'right' : name}`, owner));
      host.prepend(layer);
      region.attach(mount);
    }
  }

  function layout() {
    if (!surfaces.style.isConnected) (document.head ?? document.documentElement).append(surfaces.style);
    for (const [name, region] of regions) {
      reconcile(region, name, enabled(config, name) ? hosts(document, resolved[name]) : new Set());
    }
    const panels = enabled(config, 'sidebar') ? hosts(document, RIGHT, true) : new Set<HTMLElement>();
    for (const [panel, region] of rightRegions) {
      if (panels.has(panel)) continue;
      reconcile(region, 'sidebar', new Set());
      rightRegions.delete(panel);
    }
    const captions: TitlebarSource[] = [...regions.get('sidebar')!.mounts.values()].map(mount => ({ mount, side: 'left' }));
    for (const panel of panels) {
      const region = rightRegions.get(panel) ?? player('sidebar', true);
      rightRegions.set(panel, region);
      reconcile(region, 'sidebar', hosts(panel, PANE, true), true);
      for (const mount of region.mounts.values()) captions.push({ mount, side: 'right', panel });
    }
    titlebar.update([...regions.get('fullscreen')!.mounts.keys()], captions);
  }

  function flush() {
    frame = undefined;
    const work = dirty;
    dirty = 0;
    // Internal writes (including restoring inline priorities before plugin measurement)
    // must not invalidate another frame. Never drop external mutations on preview updates.
    observer.disconnect();
    try {
      if (work & Work.Mounts) layout();
      else if (work & Work.Geometry) titlebar.refresh();
      const mounts = [...regions.values(), ...rightRegions.values()].flatMap(region => [...region.mounts.values()]);
      if (work & (Work.Mounts | Work.Floating)) composer.update(mounts);
      else if (work & (Work.Geometry | Work.Projection)) composer.refresh();
      if (work & (Work.Mounts | Work.Plugins)) plugins.update(mounts.map(mount => mount.host));
      if (work & (Work.Mounts | Work.Floating | Work.Plugins)) surfaces.update();
      else if (work & Work.Inline) surfaces.update(inlineRoots);
      inlineRoots.clear();
    } finally {
      if (!disposed) observer.observe(document, watch);
    }
  }

  function queue(work: Work) {
    if (disposed) return;
    dirty |= work;
    if (frame === undefined) frame = window.requestAnimationFrame(flush);
  }

  function queueGeometry() {
    if (restoreHosts.size) queue(Work.Geometry);
  }

  function includes(element: Element, selector: string) {
    return element.matches(selector) || (element.childElementCount > 0 && !!element.querySelector(selector));
  }

  function checkInline(node: Element) {
    if ((node instanceof window.HTMLElement && surfaces.has(node)) || includes(node, IMPORTANT)) {
      inlineRoots.add(node);
      queue(Work.Inline);
    }
  }

  function attribute(target: Element, name: string) {
    if (hostAttributes.has(name) || name === 'data-shell-overlay'
      || ((name === 'hidden' || name === 'aria-hidden') && (includes(target, RIGHT) || target.closest(RIGHT)))) {
      return queue(Work.Mounts);
    }
    if (!restoreHosts.size) return;
    if (FLOAT_ATTRIBUTES.includes(name)) return queue(Work.Floating);
    if (target === document.documentElement || titlebar.tracks(target)) queueGeometry();
    else if (composer.tracks(target)) queue(Work.Projection);
    if (name === 'data-dsh-plugin' || plugins.contains(target) || target.matches(PLUGIN_SEAT)) queue(Work.Plugins);
    if (name === 'style' && !target.matches(IMPORTANT) && !(target instanceof window.HTMLElement && surfaces.has(target))) return;
    if (name === 'data-trajectory-scroll' || name === 'id') {
      const trajectory = target.closest('[data-conversation-composer-overlay]');
      if (trajectory) checkInline(trajectory);
    }
    if (name === 'data-code-block-banner' && target.parentElement) checkInline(target.parentElement);
    checkInline(target);
  }

  function changed(target: Element, node: Node, removed: boolean) {
    if (!(node instanceof window.Element)) return;
    if (owned(node)) {
      if (!removed || node.isConnected) return;
      if (node === surfaces.style || node.hasAttribute('data-dsh-background-layer') || titlebar.lostNode(node)) queue(Work.Mounts);
      else if (composer.lostNode(node)) queue(Work.Floating);
      return;
    }
    if (includes(node, hostSelector) || (removed && [...restoreHosts.keys()].some(mount => node.contains(mount.host)))) {
      return queue(Work.Mounts);
    }
    if (!restoreHosts.size) return;
    if (target === document.body && node.tagName === 'SPAN') queueGeometry();
    if (includes(node, FLOATING_SURFACES)) queue(Work.Floating);
    else if (!(dirty & Work.Projection) && composer.tracks(target)) queue(Work.Projection);
    if (plugins.contains(target) || plugins.contains(node) || includes(node, PLUGIN_SEAT)
        || target.matches('[data-slot="main"], [data-slot="sidebar.right.pane.tab"]')) queue(Work.Plugins);
    // :has() can begin or stop matching an inline-important ancestor, not just the changed subtree.
    if (includes(node, STRUCTURAL_CHILD)) checkInline(target.closest('[data-conversation-composer-overlay]') ?? target);
    checkInline(node);
  }

  const observer = new window.MutationObserver(records => {
    for (const record of records) {
      if (dirty & Work.Mounts) break;
      const target = record.target;
      if (!(target instanceof window.Element) || owned(target)) continue;
      if (record.attributeName) attribute(target, record.attributeName);
      else {
        for (const node of record.addedNodes) changed(target, node, false);
        for (const node of record.removedNodes) changed(target, node, true);
      }
    }
  });

  function reconcileNow() {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    dirty = Work.Mounts;
    flush();
  }

  reconcileNow();
  document.addEventListener('visibilitychange', visibility);
  return {
    next(name) {
      if (disposed) return;
      const candidates = [regions.get(name)!, ...regions.values(), ...rightRegions.values()];
      candidates.find(region => region.rotatable)?.next();
    },
    select(name, index) {
      if (!disposed) regions.get(name)?.select(index);
    },
    setPaused(value) {
      if (disposed) return;
      paused = value;
      visibility();
    },
    update(next) {
      const structural = REGION_NAMES.some(name => enabled(config, name) !== enabled(next, name));
      config = next;
      for (const [name, region] of regions) region.update(config[name]);
      for (const region of rightRegions.values()) region.update(config.sidebar, config.sidebar.right);
      if (structural) reconcileNow();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      document.removeEventListener('visibilitychange', visibility);
      observer.disconnect();
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      inlineRoots.clear();
      titlebar.dispose();
      composer.dispose();
      plugins.clear();
      surfaces.dispose();
      for (const [name, region] of regions) reconcile(region, name, new Set());
      for (const region of rightRegions.values()) reconcile(region, 'sidebar', new Set());
      rightRegions.clear();
    },
  };
}
