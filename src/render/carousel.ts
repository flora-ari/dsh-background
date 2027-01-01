import type { RegionConfig, RightSidebarLayout } from '../config.js';
import type { ImageLease, RenderOptions } from '../ports.js';

export interface ImageMount {
  host: HTMLElement;
  layer: HTMLDivElement;
  planes: [HTMLDivElement, HTMLDivElement];
}

interface Slide {
  source: string;
  lease: ImageLease;
  plane: 0 | 1;
  index: number;
}

interface Request {
  automatic: boolean;
  timeout?: number;
  image?: HTMLImageElement;
  lease?: ImageLease;
}

function imageCssUrl(source: string): string {
  return `url("${source.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n\f]/g, '')}")`;
}

function decode(image: HTMLImageElement, url: string): Promise<void> {
  if (typeof image.decode === 'function') {
    image.src = url;
    return image.decode();
  }
  return new Promise((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = reject;
    image.src = url;
  });
}

/** One clock and one pair of leases per region, independent of how many panes mirror it. */
export function createCarousel(
  window: Window & typeof globalThis,
  initial: RegionConfig,
  right: RightSidebarLayout | undefined,
  sync: (mount: ImageMount) => void,
  options: RenderOptions,
) {
  const mounts = new Map<HTMLElement, ImageMount>();
  let config = initial;
  let index = startIndex();
  let current: Slide | undefined;
  let outgoing: Slide | undefined;
  let pending: Request | undefined;
  let timer: number | undefined;
  let deadline = 0;
  let remaining: number | undefined;
  let fadeTimer: number | undefined;
  let paused = false;

  function startIndex(): number {
    const count = config.images.length;
    return (right || config.random) && count > 1 ? Math.floor(Math.random() * count) : 0;
  }

  function stopClock(): void {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
    remaining = undefined;
  }

  function schedule(): void {
    if (paused || pending || timer !== undefined || !current || config.interval === 0 || config.images.length < 2) return;
    const delay = remaining ?? config.interval * 1000;
    remaining = undefined;
    deadline = window.performance.now() + delay;
    timer = window.setTimeout(() => {
      timer = undefined;
      next(true);
    }, delay);
  }

  function cancel(): void {
    stopClock();
    const request = pending;
    pending = undefined;
    if (request?.timeout !== undefined) window.clearTimeout(request.timeout);
    request?.image?.removeAttribute('src');
    request?.lease?.release();
  }

  function clear(slide: Slide): void {
    for (const mount of mounts.values()) {
      const plane = mount.planes[slide.plane];
      plane.style.backgroundImage = '';
      plane.style.opacity = '0';
      sync(mount);
    }
    slide.lease.release();
  }

  function finishFade(): void {
    if (fadeTimer !== undefined) window.clearTimeout(fadeTimer);
    fadeTimer = undefined;
    if (outgoing) clear(outgoing);
    outgoing = undefined;
  }

  function stop(): void {
    cancel();
    finishFade();
    if (current) clear(current);
    current = undefined;
  }

  function paint(mount: ImageMount, slide: Slide, animate: boolean): void {
    const plane = mount.planes[slide.plane];
    const other = mount.planes[1 - slide.plane];
    const override = config.styles[slide.index];
    const blur = override?.blur ?? config.blur;
    const transition = animate ? `opacity ${config.transition}s ease` : 'none';
    if (plane.style.backgroundImage === '') plane.style.backgroundImage = imageCssUrl(slide.lease.url);
    plane.style.backgroundSize = right?.size ?? override?.size ?? config.size;
    plane.style.backgroundPosition = right?.position ?? override?.position ?? config.position;
    plane.style.filter = blur === 0 ? 'none' : `blur(${blur}px)`;
    plane.style.inset = blur === 0 ? '0px' : `${-Math.ceil(blur * 2)}px`;
    plane.style.transition = transition;
    plane.style.opacity = String(override?.opacity ?? config.opacity);
    other.style.transition = transition;
    other.style.opacity = '0';
    sync(mount);
  }

  function display(slide: Slide): void {
    finishFade();
    if (current && current !== slide) {
      if (config.transition > 0) {
        outgoing = current;
        fadeTimer = window.setTimeout(finishFade, Math.min(config.transition * 1000, 2_147_483_647));
      } else clear(current);
    }
    current = slide;
    pending = undefined;
    for (const mount of mounts.values()) paint(mount, slide, !!outgoing);
    schedule();
  }

  async function load(request: Request): Promise<void> {
    const attempted = new Set<string>();
    const count = config.images.length;
    for (let attempt = 0; attempt < count && pending === request; attempt++) {
      const source = config.images[index];
      if (current?.source === source) {
        if (attempt === 0) {
          current.index = index;
          display(current);
          return;
        }
      } else if (!attempted.has(source)) {
        attempted.add(source);
        let lease: ImageLease;
        try {
          if (source.startsWith('idb:')) {
            if (!options.media) throw new Error('Missing image store');
            lease = await options.media.acquire(source);
            if (pending !== request) return lease.release();
          } else lease = { url: source, release() {} };
          request.lease = lease;
          request.image = new window.Image();
          const decoded = decode(request.image, lease.url);
          if (/^https?:/i.test(lease.url)) {
            const timeout = new Promise<never>((_, reject) => {
              request.timeout = window.setTimeout(() => reject(new Error('Image timed out')), 15_000);
            });
            try { await Promise.race([decoded, timeout]); }
            finally {
              window.clearTimeout(request.timeout);
              request.timeout = undefined;
            }
          } else await decoded;
        } catch {
          if (pending !== request) return;
          request.image?.removeAttribute('src');
          request.lease?.release();
          request.lease = undefined;
          options.onFailure?.(source, true);
          if (pending !== request) return;
          index = (index + 1) % count;
          continue;
        }
        if (pending !== request) return;
        display({ source, lease, index, plane: current?.plane === 0 ? 1 : 0 });
        options.onFailure?.(source, false);
        return;
      }
      index = (index + 1) % count;
    }
    if (pending !== request) return;
    pending = undefined;
    if (current) index = current.index;
    schedule();
  }

  function select(target: number, automatic = false): void {
    if (!Number.isInteger(target) || target < 0 || target >= config.images.length) return;
    if (pending && target === index && automatic === pending.automatic) return;
    cancel();
    index = target;
    if (mounts.size) void load(pending = { automatic });
  }

  function next(automatic = false): void {
    const count = config.images.length;
    if (count < 2 || !mounts.size) return;
    const offset = config.random ? 1 + Math.floor(Math.random() * (count - 1)) : 1;
    select((index + offset) % count, automatic);
  }

  return {
    mounts, next, select,
    get rotatable() { return config.images.length > 1 && [...mounts.values()].some(mount => mount.layer.isConnected); },
    attach(mount: ImageMount) {
      mounts.set(mount.host, mount);
      if (current) paint(mount, current, false);
      else if (mounts.size === 1) select(index);
    },
    detach(mount: ImageMount) {
      mounts.delete(mount.host);
      if (!mounts.size) stop();
    },
    setPaused(value: boolean) {
      if (paused === value) return;
      paused = value;
      if (!paused) return schedule();
      if (timer !== undefined) {
        remaining = Math.max(0, deadline - window.performance.now());
        window.clearTimeout(timer);
        timer = undefined;
      }
      if (pending?.automatic) {
        cancel();
        index = current?.index ?? index;
        remaining = 0;
      }
    },
    update(next: RegionConfig, layout?: RightSidebarLayout) {
      const previous = config;
      config = next;
      right = layout;
      const changed = previous.images.length !== next.images.length
        || previous.images.some((source, i) => source !== next.images[i]);
      if (changed) {
        cancel();
        finishFade();
        const retained = current ? next.images.indexOf(current.source) : -1;
        if (current && retained < 0) stop();
        index = retained >= 0 ? retained : startIndex();
        if (current) current.index = index;
        else if (mounts.size && next.enabled && next.images.length) select(index);
      }
      if (previous.interval !== next.interval) {
        stopClock();
        if (!next.interval && pending?.automatic) {
          cancel();
          index = current?.index ?? index;
        }
      }
      if (current) {
        for (const mount of mounts.values()) paint(mount, current, !!outgoing);
      }
      schedule();
    },
  };
}
