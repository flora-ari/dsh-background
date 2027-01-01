import type { ImageMount } from './render/carousel.js';

interface ImageScene {
  scene: HTMLDivElement;
  planes: [HTMLDivElement, HTMLDivElement];
  paint: [string, string];
}

interface ComposerImage {
  kind: 'composer' | 'settings';
  clip: HTMLDivElement;
  scenes: Map<ImageMount, ImageScene>;
  position?: { value: string; priority: string };
  attribute: string | null;
}

const CARD = '[data-composer-seat][data-conversation-region="composer"] [data-composer-card]';
const MENU = '[data-trigger-menu][data-menu-material]';
const PANEL = '[data-shortcut-modal="settings"]';
export const FLOATING_SURFACES = `[data-composer-card], ${MENU}, ${PANEL}`;

/** Paint only wallpaper behind floating surfaces, never underlying application text. */
export function createComposerBackgrounds(document: Document, owner: string, queue: () => void) {
  const window = document.defaultView!;
  const images = new Map<HTMLElement, ComposerImage>();
  const observed = new Set<Element>();
  const resize = typeof window.ResizeObserver === 'function' ? new window.ResizeObserver(queue) : undefined;
  const settingsMarker = 'data-dsh-settings-open';
  const previous = document.documentElement.getAttribute(settingsMarker);

  function ownedDiv(marker: string): HTMLDivElement {
    const node = document.createElement('div');
    node.setAttribute(marker, '');
    node.setAttribute('data-dsh-background-owner', owner);
    return node;
  }

  function settingsOpen(open: boolean) {
    if (open) document.documentElement.setAttribute(settingsMarker, owner);
    else if (document.documentElement.getAttribute(settingsMarker) === owner) {
      if (previous === null) document.documentElement.removeAttribute(settingsMarker);
      else document.documentElement.setAttribute(settingsMarker, previous);
    }
  }

  function remove(surface: HTMLElement): void {
    const image = images.get(surface);
    if (!image) return;
    image.clip.remove();
    if (image.position && surface.style.position === 'relative') {
      surface.style.setProperty('position', image.position.value, image.position.priority);
    }
    const marker = `data-dsh-${image.kind}-surface`;
    if (image.attribute === null) surface.removeAttribute(marker);
    else surface.setAttribute(marker, image.attribute);
    images.delete(surface);
  }

  function add(surface: HTMLElement, kind: ComposerImage['kind']): ComposerImage {
    let position: ComposerImage['position'];
    if (['static', ''].includes(window.getComputedStyle(surface).position)) {
      position = { value: surface.style.position, priority: surface.style.getPropertyPriority('position') };
      surface.style.setProperty('position', 'relative', 'important');
    }
    const clip = ownedDiv(`data-dsh-${kind}-background`);
    clip.setAttribute('aria-hidden', 'true');
    Object.assign(clip.style, {
      position: 'absolute', inset: '0px', overflow: 'hidden', borderRadius: 'inherit',
      zIndex: '-1', pointerEvents: 'none', userSelect: 'none',
      // Transparent images must composite over the theme rather than chat or sidebar text.
      backgroundColor: 'var(--dsw-alias-bg-base, Canvas)',
    });
    surface.prepend(clip);
    const marker = `data-dsh-${kind}-surface`;
    const attribute = surface.getAttribute(marker);
    surface.setAttribute(marker, owner);
    const image: ComposerImage = { kind, clip, scenes: new Map(), position, attribute };
    images.set(surface, image);
    return image;
  }

  function syncScene(source: ImageMount, image: ImageScene): void {
    image.scene.style.backgroundColor = source.layer.style.backgroundColor;
    source.planes.forEach((plane, index) => {
      const css = plane.style.cssText;
      if (image.paint[index] === css) return;
      image.paint[index] = css;
      const copy = image.planes[index];
      copy.style.cssText = css;
      copy.style.position = 'absolute';
      copy.style.backgroundRepeat = 'no-repeat';
      copy.style.pointerEvents = 'none';
    });
  }

  function refresh() {
    const layers = new Map<ImageMount, DOMRect>();
    const clips = new Map<ComposerImage, DOMRect>();
    for (const image of images.values()) {
      clips.set(image, image.clip.getBoundingClientRect());
      for (const mount of image.scenes.keys()) {
        if (!layers.has(mount)) layers.set(mount, mount.layer.getBoundingClientRect());
      }
    }
    for (const [image, bounds] of clips) {
      for (const [mount, scene] of image.scenes) {
        const rect = layers.get(mount)!;
        Object.assign(scene.scene.style, {
          left: `${rect.left - bounds.left}px`, top: `${rect.top - bounds.top}px`,
          width: `${rect.width}px`, height: `${rect.height}px`,
        });
      }
    }
  }

  function update(mounts: ImageMount[]): void {
    const desired = new Map<HTMLElement, { sources: ImageMount[]; kind: ComposerImage['kind'] }>();
    let settings = false;
    if (mounts.length) {
      for (const card of document.querySelectorAll<HTMLElement>(CARD)) {
        const sources = mounts.filter(mount => mount.host.contains(card));
        if (!sources.length) continue;
        desired.set(card, { sources, kind: 'composer' });
        for (const menu of card.querySelectorAll<HTMLElement>(MENU)) desired.set(menu, { sources, kind: 'composer' });
      }
      for (const panel of document.querySelectorAll<HTMLElement>(PANEL)) {
        settings = true;
        desired.set(panel, { sources: mounts, kind: 'settings' });
      }
    }
    settingsOpen(settings);
    for (const [surface, image] of images) {
      if (desired.get(surface)?.kind !== image.kind || image.clip.parentElement !== surface) remove(surface);
    }
    const elements = new Set<Element>();
    for (const [surface, { sources, kind }] of desired) {
      const image = images.get(surface) ?? add(surface, kind);
      elements.add(surface);
      for (const [mount, scene] of image.scenes) {
        if (sources.includes(mount)) continue;
        scene.scene.remove();
        image.scenes.delete(mount);
      }
      for (const [order, mount] of sources.entries()) {
        let scene = image.scenes.get(mount);
        if (!scene) {
          const layer = ownedDiv(`data-dsh-${kind}-scene`);
          Object.assign(layer.style, { position: 'absolute', overflow: 'hidden', filter: kind === 'settings' ? 'blur(6px)' : 'blur(4px)' });
          const planes: ImageScene['planes'] = [ownedDiv(`data-dsh-${kind}-plane`), ownedDiv(`data-dsh-${kind}-plane`)];
          layer.append(...planes);
          image.clip.append(layer);
          scene = { scene: layer, planes, paint: ['unset', 'unset'] };
          image.scenes.set(mount, scene);
          syncScene(mount, scene);
        }
        scene.scene.style.zIndex = String(order);
        elements.add(mount.layer);
      }
    }
    for (const element of observed) {
      if (elements.has(element)) continue;
      resize?.unobserve(element);
      observed.delete(element);
    }
    for (const element of elements) {
      if (observed.has(element)) continue;
      resize?.observe(element);
      observed.add(element);
    }
    refresh();
  }

  function scroll() { if (images.size) queue(); }
  document.addEventListener('scroll', scroll, true);
  return {
    update, refresh,
    tracks(node: Element) {
      for (const [surface, image] of images) {
        if (node.contains(surface)) return true;
        // A sibling can move the card without resizing it or its layer. Limit
        // invalidation to its innermost host, not the whole fullscreen tree.
        if (image.kind === 'composer') {
          const nearest = surface.closest('[data-dsh-background-chat], [data-dsh-background-right], [data-dsh-background-fullscreen]');
          if (nearest?.contains(node)) return true;
        }
      }
      return false;
    },
    sync(mount: ImageMount) {
      for (const image of images.values()) {
        const scene = image.scenes.get(mount);
        if (scene) syncScene(mount, scene);
      }
    },
    lostNode(node: Node): boolean {
      return [...images.values()].some(image => image.clip === node && !image.clip.isConnected);
    },
    dispose() {
      resize?.disconnect();
      observed.clear();
      document.removeEventListener('scroll', scroll, true);
      for (const surface of images.keys()) remove(surface);
      settingsOpen(false);
    },
  };
}
