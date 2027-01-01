const ICON_ATTRIBUTE = 'data-dsh-background-settings-icon';
const NAV_SELECTOR = '[data-shortcut-modal="settings"] nav';

/** Legacy shells place the default SVG directly in the button, without an icon slot. */
export function mountSettingsIcon(document: Document, source: string, label: string | (() => string) = '背景 / Background'): () => void {
  const Observer = document.defaultView?.MutationObserver;
  if (!Observer) return () => {};

  const style = document.createElement('style');
  style.setAttribute('data-dsh-background-settings-icon-style', '');
  style.textContent = `${NAV_SELECTOR} button > img[${ICON_ATTRIBUTE}] + svg { display: none !important; }`;
  document.head.append(style);
  const navs = new Map<Element, () => void>();

  const track = (nav: Element) => {
    if (navs.has(nav) || !nav.isConnected) return;
    let image: HTMLImageElement | undefined;
    const sync = () => {
      const text = typeof label === 'function' ? label() : label;
      const matches = [...nav.querySelectorAll('button')]
        .filter(button => button.closest('nav') === nav && button.textContent?.trim() === text);
      // These shells expose no section id, so a duplicate label cannot be disambiguated.
      const button = matches.length === 1 ? matches[0] : undefined;
      const original = button?.querySelector('[data-slot="settings.section.icon"]')
        ? null : button?.querySelector<SVGSVGElement>(':scope > svg');
      if (original && image?.nextElementSibling === original) return;
      image?.remove();
      image = undefined;
      if (!original || original.previousElementSibling?.hasAttribute(ICON_ATTRIBUTE)) return;
      image = document.createElement('img');
      image.setAttribute(ICON_ATTRIBUTE, '');
      image.src = source;
      image.alt = '';
      image.setAttribute('aria-hidden', 'true');
      image.draggable = false;
      image.width = Number(original.getAttribute('width')) || 16;
      image.height = Number(original.getAttribute('height')) || 16;
      image.style.cssText = 'display:block;flex:none;object-fit:contain';
      // Preserve React's SVG: removing the adjacent image restores the gear.
      original.before(image);
    };
    sync();
    // React may update a localized label in place. Only watch text inside this nav.
    const observer = new Observer(sync);
    observer.observe(nav, { childList: true, subtree: true, characterData: true });
    navs.set(nav, () => {
      observer.disconnect();
      image?.remove();
    });
  };

  document.querySelectorAll(NAV_SELECTOR).forEach(track);
  const discovery = new Observer(records => {
    for (const [nav, stop] of navs) {
      if (nav.isConnected && nav.matches(NAV_SELECTOR)) continue;
      stop();
      navs.delete(nav);
    }
    for (const { addedNodes } of records) {
      for (const node of addedNodes) {
        if (node.nodeType !== 1) continue;
        const added = node as Element;
        if (added.matches(NAV_SELECTOR)) track(added);
        else added.querySelectorAll(NAV_SELECTOR).forEach(track);
      }
    }
  });
  discovery.observe(document.body, { childList: true, subtree: true });
  return () => {
    discovery.disconnect();
    for (const stop of navs.values()) stop();
    navs.clear();
    style.remove();
  };
}
