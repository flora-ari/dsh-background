export const css = `
.dsh-bg-settings {
  --bg-border: var(--dsw-alias-border-l3, color-mix(in srgb, currentColor 20%, transparent));
  --bg-accent: var(--dsw-alias-state-business-primary, Highlight);
  --bg-fill: var(--dsw-alias-bg-layer-1, Canvas);
  --bg-radius: var(--dsw-radius-sm, 8px);
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit; font-size: 14px; line-height: 1.5; width: 100%; max-width: 860px; padding: 8px;
  box-sizing: border-box; accent-color: var(--bg-accent);
}
.dsh-bg-settings * { box-sizing: border-box }
.dsh-bg-settings [hidden] { display: none !important }
.dsh-bg-settings h2 { font-size: 20px; margin: 0 0 6px }
.dsh-bg-settings h3 { font-size: 15px; margin: 0 }
.dsh-bg-settings p { margin: 0; overflow-wrap: anywhere }
.dsh-bg-settings .bg-muted { font-size: 13px; color: var(--dsw-alias-label-secondary, color-mix(in srgb, currentColor 78%, transparent)) }
.dsh-bg-settings .bg-error { font-size: 13px; color: var(--dsw-alias-state-error-primary, CanvasText); white-space: pre-wrap }
.dsh-bg-settings fieldset { min-width: 0; padding: 0; margin: 12px 0 0; border: 0 }
.dsh-bg-settings .bg-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px }
.dsh-bg-settings .bg-check { display: inline-flex; align-items: center; gap: 8px; margin-right: 12px }
.dsh-bg-settings .bg-tabs { margin: 18px 0 0; gap: 4px }
.dsh-bg-settings .bg-block { padding: 16px 0; display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr) }
.dsh-bg-settings .bg-block + .bg-block, .dsh-bg-settings .bg-image { border-top: 1px solid var(--bg-border) }
.dsh-bg-settings .bg-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px 24px }
.dsh-bg-settings .bg-field { display: flex; flex-direction: column; gap: 5px; min-width: 0 }
.dsh-bg-settings .bg-numeric { display: grid; grid-template-columns: 1fr minmax(76px, 30%); gap: 12px; font-variant-numeric: tabular-nums }
.dsh-bg-settings .bg-numeric > *, .dsh-bg-settings .bg-field > *, .dsh-bg-settings input { min-width: 0; max-width: 100% }
.dsh-bg-settings input[type=range] { cursor: pointer; margin: 0; width: 100% }
.dsh-bg-settings input[type=file] { color: inherit; font: inherit }
.dsh-bg-settings input[type=number] { text-align: right }
.dsh-bg-settings .bg-url > :first-child { flex: 1 1 210px; min-width: 0 }
.dsh-bg-settings :is(.bg-field, .bg-numeric, .bg-url) > input:is([type=text], [type=number], [type=url]),
.dsh-bg-settings select, .dsh-bg-settings textarea {
  color: inherit; border: 1px solid var(--dsw-alias-border-l4, var(--bg-border)); font: inherit;
  background: var(--bg-fill); border-radius: var(--bg-radius); min-height: 32px; padding: 4px 8px;
}
.dsh-bg-settings option { background: var(--bg-fill); color: inherit }
.dsh-bg-settings [data-bg-button] {
  cursor: pointer; border: 1px solid transparent; color: inherit; background: transparent; font: inherit;
  border-radius: var(--dsw-radius-md, 10px); padding: 6px 12px; min-height: 36px;
}
.dsh-bg-settings [data-bg-button][data-size=sm] { font-size: 13px; padding: 4px 8px; min-height: 28px; border-radius: var(--bg-radius) }
.dsh-bg-settings [data-bg-button=outline] { border-color: var(--bg-border) }
.dsh-bg-settings [data-bg-button]:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, currentColor 8%, transparent)) }
.dsh-bg-settings [data-bg-button=primary] { background: var(--dsw-alias-button-primary-fill, CanvasText); color: var(--dsw-alias-label-primary-foreground, Canvas) }
.dsh-bg-settings [data-bg-button=primary]:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, CanvasText) }
.dsh-bg-settings [data-bg-button]:disabled { opacity: .45; cursor: not-allowed }
.dsh-bg-settings :is(input, select, textarea, button, summary):focus-visible { outline: 2px solid var(--bg-accent); outline-offset: 2px }
.dsh-bg-settings .bg-image { display: grid; gap: 6px; padding-top: 12px; min-width: 0 }
.dsh-bg-settings .bg-source { flex: 1 1 100px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.dsh-bg-settings .bg-thumb { color: inherit; cursor: zoom-in; background: var(--bg-fill); border-radius: var(--bg-radius); width: 84px; height: 56px; border: none; padding: 0 }
.dsh-bg-settings .bg-thumb img { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: inherit }
.dsh-bg-settings .bg-lightbox { border: none; background: var(--bg-fill); color: inherit; border-radius: var(--bg-radius) }
.dsh-bg-settings .bg-lightbox::backdrop { background: var(--dsw-alias-bg-mask-1, color-mix(in srgb, CanvasText 65%, transparent)) }
.dsh-bg-settings .bg-lightbox img { display: block; max-height: 75vh; max-width: 85vw; object-fit: contain }
.dsh-bg-settings summary { cursor: pointer; padding-block: 4px }
.dsh-bg-settings details[open] > :not(summary) { margin-top: 10px }
.dsh-bg-settings textarea { width: 100%; min-height: 260px; font: 13px/1.5 ui-monospace, monospace; resize: vertical }
.dsh-bg-settings .bg-footer { position: sticky; bottom: 0; background: var(--dsw-alias-bg-layer-2, Canvas); border-top: 1px solid var(--bg-border); padding: 12px 0 }
.dsh-bg-settings [role=status]:not(:empty) { margin-bottom: 8px; max-height: 6em; overflow-y: auto }
`;
