const GLASS = `:is(
  [class*="_userStack"] > [class*="_bubble"], [data-context-injection-body], [data-system-prompt-body],
  [data-variant="others"] pre[class*="_body"], [data-message-attachments] > [class*="_fileCard"],
  [class*="_markdown"] :not(pre) > code, [class*="_markdown"] pre, [class*="_markdown"] blockquote,
  [class*="_markdown"] [class*="_tableScroll"], [data-presented-file], .md-code-block,
  [data-read], [data-diff], [data-terminal], [data-search], [data-web]
)`;
const CHROME = `:is(
  .md-code-block > :has(> [data-code-block-banner]), .md-code-block [data-code-block-banner],
  .md-code-block [data-code-block-content], .md-code-block pre, .md-code-block pre > code,
  [data-read] > [data-code-block-banner], [data-diff] > [data-code-block-banner],
  [data-terminal] button[class*="_copyButton"], [data-search] > [class*="_header"],
  [class*="_markdown"] [class*="_tableScroll"] :is(table, thead, tbody, tr, th, td)
)`;
const CONTENT = ':is([data-slot="conversation.chat.flow"], [data-chat-node-key], [data-slot="conversation.chat.node"])';
const TRANSPARENT = { 'background-color': 'transparent' };
const CLEAR = { ...TRANSPARENT, 'background-image': 'none' };
const GLASS_FILL = { ...CLEAR, 'backdrop-filter': 'blur(6px)' };
const NESTED = { ...CLEAR, 'backdrop-filter': 'none' };

type Rule = [string, Record<string, string>];
interface SavedProperty {
  value: string;
  applied: string;
  priority: string;
}

function rulesFor(owner: string): Rule[] {
  const full = `[data-dsh-background-fullscreen="${owner}"]`;
  const chat = `[data-dsh-background-chat="${owner}"]`;
  const left = `[data-dsh-background-sidebar="${owner}"]`;
  const right = `[data-dsh-background-right="${owner}"]`;
  const layout = `:is(${full}, ${chat}, ${right})`;
  const messages = `:is(${layout} ${CONTENT}, ${layout}${CONTENT})`;
  const sidebar = `:is(${left}, ${full} [data-slot="sidebar"] > *)`;
  const trace = `:is(${full}, ${chat}) [data-slot="conversation.view"] > [data-conversation-composer-overlay]:has([data-trajectory-scroll])`;
  const task = `${full} [data-slot="main"] > [data-testid="task-manager-page"]`;
  const composer = `[data-dsh-composer-surface="${owner}"]`;
  const settings = `[data-dsh-settings-surface="${owner}"]`;
  return [
    [`${full}, ${full} [data-slot="sidebar"] > *, ${full} [data-slot="main.conversation"] > *,
      ${full} :has(> [data-slot="sidebar"], > [data-slot="main"]),
      ${full} > [class*="_centerCol"]:has(> [class*="_mainPanel"] > [data-slot="main"]),
      ${full} > [data-rightbar-col], ${full} > [data-rightbar-col] [data-sidebar-right-panel] [data-dockkit-pane][data-dockkit-content],
      ${task}, ${task} > aside`, TRANSPARENT],
    [`:is(${full}, ${left}) [data-slot="sidebar.workspaces"] > *`, { ...TRANSPARENT, '--dsw-specific-sidebar-fill': 'transparent' }],
    [`${sidebar} [class*="_scrollRegion"] > span[class*="_scrollFade"][aria-hidden="true"]`, { 'background-image': 'none' }],
    [`${sidebar} button[class*="_newSession"], ${right}[data-dockkit-content],
      ${right} [data-dockkit-strip] [data-dockkit-tab], ${right} [data-slot="sidebar.right.pane.tab"] > *`, TRANSPARENT],
    [`${trace}, ${trace} > [role="toolbar"], ${trace} > section > div:first-child,
      ${trace} [data-trajectory-scroll], ${trace} :has(> [data-trajectory-scroll]),
      ${trace} [data-trajectory-scroll] > table, ${trace} aside:has(#trajectory-detail-panel)`, TRANSPARENT],
    [`${layout} [data-chat-node-key]`, TRANSPARENT],
    [`${messages} ${CHROME}, ${layout} [data-composer-seat][data-conversation-region="composer"]`, CLEAR],
    [`${messages} ${GLASS}`, GLASS_FILL],
    [`${messages} ${GLASS} ${GLASS}`, NESTED],
    [`[data-dsh-plugin-surface="${owner}-clear"]`, CLEAR],
    [`[data-dsh-plugin-surface="${owner}-glass"]`, GLASS_FILL],
    [`[data-dsh-plugin-surface="${owner}-nested"]`, NESTED],
    [composer, { ...NESTED, isolation: 'isolate' }],
    [`${composer}[data-trigger-menu]`, {
      '--dsw-menu-surface-fill': 'transparent', '--dsw-menu-backdrop-filter': 'none', '--dsw-specific-menu': 'transparent',
    }],
    [`${composer} button[class*="_add"][aria-haspopup="listbox"]`, { ...TRANSPARENT, 'backdrop-filter': 'none' }],
    [settings, {
      'background-color': 'color-mix(in srgb, var(--dsw-alias-bg-layer-2) 30%, transparent)',
      '--dsw-alias-settings-card-fill': 'color-mix(in srgb, var(--dsw-alias-bg-layer-2) 20%, transparent)',
      'backdrop-filter': 'none', isolation: 'isolate',
    }],
    [`body > [role="presentation"] > [aria-hidden="true"]:has(+ ${settings})`, { ...TRANSPARENT, 'backdrop-filter': 'none' }],
    [`html[data-dsh-settings-open="${owner}"] [data-slot="main"]`, { visibility: 'hidden', '--dsh-background-image-visibility': 'visible' }],
  ];
}

export function createSurfaces(document: Document, owner: string) {
  const rules = rulesFor(owner);
  const style = document.createElement('style');
  style.setAttribute('data-dsh-background-styles', owner);
  style.setAttribute('data-dsh-background-owner', owner);
  style.textContent = `
    [data-dsh-background-layer][data-dsh-background-owner="${owner}"] {
      position: absolute; inset: 0; z-index: -1; overflow: hidden;
      pointer-events: none !important; user-select: none !important;
      visibility: var(--dsh-background-image-visibility, inherit); border-radius: inherit;
    }
    [data-dsh-background-plane][data-dsh-background-owner="${owner}"] {
      position: absolute; inset: 0; opacity: 0; background-repeat: no-repeat;
      pointer-events: none !important; visibility: var(--dsh-background-image-visibility, inherit);
    }
    html[data-windows-titlebar] [data-dsh-background-caption-frame="${owner}"]::before {
      background-color: transparent !important;
    }
  ` + rules.map(([selector, declarations]) => `${selector} {${Object.entries(declarations)
    .map(([property, value]) => `${property}: ${value} !important;`).join(' ')}}`).join('\n');

  // Stylesheets cannot override inline !important. Track only properties we actually replace.
  const saved = new Map<HTMLElement, Map<string, SavedProperty>>();
  function reconcile(node: HTMLElement, restore = false): void {
    const inline = node.style;
    const before = saved.get(node) ?? new Map<string, SavedProperty>();
    const desired = new Map<string, string>();
    if (!restore && node.isConnected) {
      for (const [selector, styles] of rules) {
        const important = Object.keys(styles).filter(property => before.has(property) || inline.getPropertyPriority(property) === 'important');
        if (important.length && node.matches(selector)) {
          for (const property of important) desired.set(property, styles[property]);
        }
      }
    }
    for (const [property, original] of before) {
      if (inline.getPropertyValue(property) !== original.applied || inline.getPropertyPriority(property) !== original.priority) {
        before.delete(property);
        if (inline.getPropertyPriority(property) !== 'important') desired.delete(property);
      } else if (!desired.has(property)) {
        inline.setProperty(property, original.value, 'important');
        before.delete(property);
      }
    }
    for (const [property, value] of desired) {
      const existing = inline.getPropertyValue(property);
      if (existing === value) continue;
      const original = before.get(property)?.value ?? existing;
      inline.setProperty(property, value, 'important');
      before.set(property, { value: original, applied: inline.getPropertyValue(property), priority: inline.getPropertyPriority(property) });
    }
    if (before.size) saved.set(node, before);
    else saved.delete(node);
  }

  return {
    style,
    has: (element: HTMLElement) => saved.has(element),
    restore: (element: HTMLElement) => reconcile(element, true),
    update(roots?: Iterable<Element>) {
      const candidates = new Set<Element>(roots ? [] : saved.keys());
      for (const root of roots ?? [document.documentElement]) {
        if (root.matches('[style*="!"]') || (root instanceof document.defaultView!.HTMLElement && saved.has(root))) candidates.add(root);
        for (const node of root.querySelectorAll('[style*="!"]')) candidates.add(node);
      }
      for (const node of candidates) {
        if (node instanceof document.defaultView!.HTMLElement && !node.hasAttribute('data-dsh-background-owner')) reconcile(node);
      }
    },
    dispose() {
      for (const node of saved.keys()) reconcile(node, true);
      style.remove();
    },
  };
}
