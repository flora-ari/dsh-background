export const PLUGIN_SEAT = '[data-slot="main"] > *, [data-slot="sidebar.right.pane.tab"] > *, [data-dsh-plugin]';
const MARKER = 'data-dsh-plugin-surface';
const LAYOUT_ELEMENTS = 'div, main, section, aside, article, header, footer, nav, form, ul, ol, li';
const NATIVE_CONTENT = '[data-slot="main.conversation"], [data-testid="task-manager-page"], [data-slot="conversation.chat.flow"], [data-chat-node-key]';
const FOREGROUND = [
  'button', 'a', 'input', 'textarea', 'select', 'option', 'pre', 'code', 'figure', 'table',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]', '[role="checkbox"]', '[role="switch"]', '[role="tab"]',
  '[role="menu"]', '[role="listbox"]', '[role="dialog"]', '[role="alertdialog"]',
  '[role="tooltip"]', '[role="status"]', '[role="alert"]', '[role="img"]',
  '[aria-selected="true"]', '[aria-pressed="true"]',
].join(', ');

function neutral(style: CSSStyleDeclaration): boolean {
  if (style.backgroundImage.includes('url(')) return false;
  const color = style.backgroundColor;
  const rgb = color.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (!rgb) return !color || color === 'transparent';
  const channels = rgb.slice(1, 4).map(Number);
  return Math.max(...channels) - Math.min(...channels) <= 24;
}

function isPanel(style: CSSStyleDeclaration): boolean {
  return [style.borderRadius, style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomLeftRadius,
    style.borderBottomRightRadius, style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth,
    style.borderLeftWidth].some(value => parseFloat(value) > 0);
}

/** Only unknown plugin layouts require inspecting computed fills and card boundaries. */
export function createPluginSurfaces(document: Document, owner: string, restore: (element: HTMLElement) => void) {
  const window = document.defaultView!;
  const marked = new Map<HTMLElement, string | null>();
  const roots = new Set<HTMLElement>();

  function clear() {
    for (const [node, value] of marked) {
      restore(node);
      if (value === null) node.removeAttribute(MARKER);
      else node.setAttribute(MARKER, value);
    }
    marked.clear();
    roots.clear();
  }

  function update(hosts: HTMLElement[]) {
    // Measure native fills, not the transparent override from the previous pass.
    clear();
    const desired = new Map<HTMLElement, 'clear' | 'glass' | 'nested'>();
    const panels = new Set<HTMLElement>();
    for (const host of hosts) {
      for (const root of host.querySelectorAll(PLUGIN_SEAT)) {
        if (!(root instanceof window.HTMLElement) || root.hasAttribute('data-dsh-background-owner')
          || root.closest(FOREGROUND) || root.closest(NATIVE_CONTENT) || root.querySelector(NATIVE_CONTENT)) continue;
        roots.add(root);
      }
    }
    for (const root of roots) {
      if ([...roots].some(other => other !== root && other.contains(root))) continue;
      const parent = root.parentElement;
      if (parent?.matches('[data-slot="main"], [data-slot="sidebar.right.pane.tab"]')) desired.set(parent, 'clear');
      desired.set(root, 'clear');
      for (const surface of root.querySelectorAll(LAYOUT_ELEMENTS)) {
        if (!(surface instanceof window.HTMLElement) || surface.hasAttribute('data-dsh-background-owner')
          || surface.closest(FOREGROUND) || surface.closest(NATIVE_CONTENT)) continue;
        const style = window.getComputedStyle(surface);
        if (!neutral(style)) continue;
        if (!surface.children.length || !isPanel(style)) {
          desired.set(surface, 'clear');
          continue;
        }
        panels.add(surface);
        let ancestor = surface.parentElement;
        while (ancestor && !panels.has(ancestor)) ancestor = ancestor.parentElement;
        desired.set(surface, ancestor ? 'nested' : 'glass');
      }
    }
    for (const [node, kind] of desired) {
      marked.set(node, node.getAttribute(MARKER));
      node.setAttribute(MARKER, `${owner}-${kind}`);
    }
  }

  return {
    update, clear,
    contains(node: Element) {
      for (const root of roots) if (root.contains(node)) return true;
      return false;
    },
  };
}
