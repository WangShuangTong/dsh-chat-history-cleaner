/** One injected stylesheet for every history-cleaner surface. */

/** CSS class prefix shared by all plugin markup. */
export const STYLE_ELEMENT_ID = 'dsh-chat-history-cleaner-styles'

/** Injected style text. Uses DSH theme tokens with neutral fallbacks. */
export const CSS = `
.dsh-hcc-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  border: 0;
  border-top: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.06));
  margin-top: 4px;
  padding: 8px 10px;
  background: transparent;
  color: var(--dsw-alias-state-error-primary, #c62828);
  font: inherit;
  font-size: 13px;
  text-align: left;
  border-radius: 0 0 8px 8px;
  cursor: pointer;
}
.dsh-hcc-menu-item:hover,
.dsh-hcc-menu-item:focus-visible {
  background: var(--dsw-alias-interactive-bg-hover-danger, rgba(236, 19, 19, 0.06));
  outline: none;
}
.dsh-hcc-menu-item svg { flex: none; }

.dsh-hcc-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 18, 24, 0.38);
}
.dsh-hcc-dialog {
  box-sizing: border-box;
  width: min(520px, 100%);
  padding: 22px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1));
  border-radius: 16px;
  background: var(--dsw-specific-menu, #ffffff);
  color: var(--dsw-alias-label-primary, #1f2329);
  box-shadow: 0 24px 64px rgba(15, 18, 24, 0.28);
}
.dsh-hcc-title {
  margin: 0 0 10px;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
}
.dsh-hcc-message {
  margin: 0;
  color: var(--dsw-alias-label-secondary, #646a73);
  font-size: 13px;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.dsh-hcc-error {
  margin-top: 12px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--dsw-static-red-50, #fef2f2);
  color: var(--dsw-alias-state-error-primary, #b42318);
  font-size: 12.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.dsh-hcc-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
.dsh-hcc-button {
  box-sizing: border-box;
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.14));
  border-radius: 10px;
  background: transparent;
  color: var(--dsw-alias-label-primary, #1f2329);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.dsh-hcc-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.04)); }
.dsh-hcc-button:disabled { opacity: 0.5; cursor: default; }
.dsh-hcc-button-primary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill, #1f2329);
  color: #ffffff;
}
.dsh-hcc-button-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, #3a3f47); }
.dsh-hcc-button-danger {
  border-color: transparent;
  background: var(--dsw-alias-state-error-primary, #b42318);
  color: #ffffff;
}
.dsh-hcc-button-danger:hover:not(:disabled) { background: var(--dsw-static-red-600, #9f1c1c); }
.dsh-hcc-button-sm { height: 28px; padding: 0 10px; border-radius: 8px; font-size: 12px; }

.dsh-hcc-toast {
  position: fixed;
  left: 50%;
  bottom: 28px;
  z-index: 10001;
  transform: translateX(-50%);
  max-width: min(560px, calc(100vw - 32px));
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--dsw-alias-button-primary-fill, #1f2329);
  color: #ffffff;
  font-size: 13px;
  line-height: 1.5;
  box-shadow: 0 12px 32px rgba(15, 18, 24, 0.24);
}
.dsh-hcc-toast-error { background: var(--dsw-alias-state-error-primary, #b42318); }
.dsh-hcc-toast-info { background: var(--dsw-alias-button-primary-fill, #1f2329); }

.dsh-hcc-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 4px 0 24px;
  color: var(--dsw-alias-label-primary, #1f2329);
  font-size: 13px;
}
.dsh-hcc-header { display: flex; flex-direction: column; gap: 4px; }
.dsh-hcc-heading { margin: 0; font-size: 16px; font-weight: 600; }
.dsh-hcc-description { margin: 0; color: var(--dsw-alias-label-secondary, #646a73); font-size: 12.5px; line-height: 1.6; }
.dsh-hcc-stats { display: flex; flex-wrap: wrap; gap: 10px; }
.dsh-hcc-stat {
  flex: 1 1 140px;
  padding: 10px 14px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
  border-radius: 12px;
  background: var(--dsw-alias-bg-l1, rgba(0, 0, 0, 0.02));
}
.dsh-hcc-stat-label { color: var(--dsw-alias-label-secondary, #646a73); font-size: 11.5px; }
.dsh-hcc-stat-value { margin-top: 2px; font-size: 15px; font-weight: 600; }
.dsh-hcc-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dsh-hcc-notice {
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1));
  border-left: 3px solid var(--dsw-alias-brand-primary, #1f2329);
  border-radius: 10px;
  background: var(--dsw-alias-bg-l1, rgba(0, 0, 0, 0.03));
  color: var(--dsw-alias-label-secondary, #646a73);
  font-size: 12.5px;
  line-height: 1.6;
}
.dsh-hcc-search-note {
  color: var(--dsw-alias-label-secondary, #646a73);
  font-size: 11.5px;
  line-height: 1.5;
}
.dsh-hcc-input {
  box-sizing: border-box;
  flex: 1 1 220px;
  min-width: 180px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.14));
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
}
.dsh-hcc-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #1f2329); outline-offset: 1px; }
.dsh-hcc-chip,
.dsh-hcc-select {
  box-sizing: border-box;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.14));
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #646a73);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.dsh-hcc-select { border-radius: 8px; padding: 0 8px; }
.dsh-hcc-project-select {
  min-width: 160px;
  max-width: 280px;
  flex: 0 1 280px;
}
.dsh-hcc-chip-active {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill, #1f2329);
  color: #ffffff;
}
.dsh-hcc-table {
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1));
  border-radius: 12px;
  overflow: hidden;
  background: var(--dsw-alias-button-elevated-fill, #ffffff);
}
.dsh-hcc-row-head,
.dsh-hcc-row {
  display: grid;
  grid-template-columns: 34px minmax(0, 2.2fr) minmax(0, 1.5fr) 128px 84px 150px;
  gap: 8px;
  align-items: center;
  padding: 8px 12px;
}
.dsh-hcc-row-head {
  color: var(--dsw-alias-label-secondary, #646a73);
  font-size: 11.5px;
  background: var(--dsw-alias-bg-l1, rgba(0, 0, 0, 0.03));
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
}
.dsh-hcc-row + .dsh-hcc-row { border-top: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.05)); }
.dsh-hcc-row:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.025)); }
.dsh-hcc-row-disabled { opacity: 0.62; }
.dsh-hcc-cell { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-hcc-cell-title { display: flex; flex-direction: column; gap: 3px; overflow: hidden; white-space: normal; }
.dsh-hcc-title-line { display: flex; align-items: center; gap: 8px; min-width: 0; }
.dsh-hcc-title-text { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.dsh-hcc-open {
  flex: none;
  padding: 2px 8px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.14));
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #646a73);
  font: inherit;
  font-size: 11px;
  line-height: 1.6;
  cursor: pointer;
}
.dsh-hcc-open:hover:not(:disabled) {
  border-color: var(--dsw-alias-brand-primary, #1f2329);
  color: var(--dsw-alias-brand-primary, #1f2329);
}
.dsh-hcc-open:disabled { opacity: 0.45; cursor: default; }
.dsh-hcc-badges { display: flex; flex-wrap: wrap; gap: 4px; }
.dsh-hcc-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-l1, rgba(0, 0, 0, 0.05));
  color: var(--dsw-alias-label-secondary, #646a73);
  font-size: 10.5px;
  line-height: 1.5;
}
.dsh-hcc-badge-archived { background: var(--dsw-static-blue-50, #eff6ff); color: var(--dsw-static-blue-600, #1d4ed8); }
.dsh-hcc-badge-live { background: var(--dsw-static-green-50, #ecfdf3); color: var(--dsw-static-green-700, #027a48); }
.dsh-hcc-badge-blocked { background: var(--dsw-static-red-50, #fef2f2); color: var(--dsw-alias-state-error-primary, #b42318); }
.dsh-hcc-checkbox { width: 15px; height: 15px; accent-color: var(--dsw-alias-brand-primary, #1f2329); cursor: pointer; }
.dsh-hcc-checkbox:disabled { cursor: default; }
.dsh-hcc-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.1));
  border-radius: 12px;
}
.dsh-hcc-footer-info { color: var(--dsw-alias-label-secondary, #646a73); font-size: 12px; }
.dsh-hcc-footer-actions { display: flex; gap: 8px; }
.dsh-hcc-trash {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 4px;
  border-top: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.06));
}
.dsh-hcc-trash-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.dsh-hcc-trash-title { font-size: 14px; font-weight: 600; }
.dsh-hcc-trash-desc { color: var(--dsw-alias-label-secondary, #646a73); font-size: 12px; }
.dsh-hcc-trash-list { display: flex; flex-direction: column; gap: 8px; }
.dsh-hcc-trash-entry {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
  border-radius: 10px;
  background: var(--dsw-alias-bg-l1, rgba(0, 0, 0, 0.015));
}
.dsh-hcc-trash-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1 1 260px; }
.dsh-hcc-trash-meta { color: var(--dsw-alias-label-secondary, #646a73); font-size: 11.5px; }
.dsh-hcc-trash-names { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.dsh-hcc-trash-actions { display: flex; gap: 6px; }
.dsh-hcc-empty,
.dsh-hcc-loading,
.dsh-hcc-error {
  padding: 28px 16px;
  text-align: center;
  color: var(--dsw-alias-label-secondary, #646a73);
  font-size: 13px;
}
.dsh-hcc-error { color: var(--dsw-alias-state-error-primary, #b42318); }
.dsh-hcc-retry { margin-left: 8px; }
.dsh-hcc-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
@media (max-width: 760px) {
  .dsh-hcc-row-head,
  .dsh-hcc-row { grid-template-columns: 32px minmax(0, 1fr) 84px 128px; }
  .dsh-hcc-col-cwd,
  .dsh-hcc-col-updated { display: none; }
}
@media (max-width: 520px) {
  .dsh-hcc-row-head,
  .dsh-hcc-row { grid-template-columns: 32px minmax(0, 1fr) 84px; }
  .dsh-hcc-col-state { display: none; }
  .dsh-hcc-dialog { padding: 18px; }
}
`
