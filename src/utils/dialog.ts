import type { DialogHelper } from 'zotero-plugin-toolkit';
import { getString } from './locale';

const HTML_NS = 'http://www.w3.org/1999/xhtml';

// ztoolkit dialogs are about:blank documents whose root is left unpainted, so on macOS the
// native (often light) window background shows through around the body's 8px margin.
const DIALOG_CSS = `
:root {
  appearance: none;
  background: var(--material-sidepane);
}
`;

/**
 * Opens a `ztoolkit.Dialog` sized to its content and centered on the Zotero window. The dialog's
 * `loadCallback` must call `fixDialogWindow`.
 *
 * ztoolkit's own `fitContent` shows the empty about:blank window at the default size, centers
 * it at that size and calls `sizeToContent` 300ms later, so the dialog visibly jumps from small
 * to large and grows down-right off center. Instead keep the window hidden until
 * `fixDialogWindow` has fitted it.
 */
export function openDialog(dialog: DialogHelper, title: string) {
  dialog.open(title, { centerscreen: true, resizable: true, fitContent: false });
  setWindowVisible(dialog.window, false);
}

/** Fixes for a window opened with `openDialog`; call from `dialogData.loadCallback`. */
export function fixDialogWindow(win: Window) {
  try {
    const doc = win.document;
    const style = doc.createElementNS(HTML_NS, 'style');
    style.textContent = DIALOG_CSS;
    (doc.head ?? doc.documentElement)!.append(style);
    anchorSelectPopups(doc);
    // ztoolkit has just appended the content and its stylesheets. Those are already cached by
    // the main window, so they apply synchronously and the size is right now; refit when each
    // one loads in case one wasn't.
    fitAndCenter(win);
    for (const link of Array.from(doc.querySelectorAll('link[rel="stylesheet"]')) as Element[]) {
      link.addEventListener('load', () => fitAndCenter(win), { once: true });
    }
  } finally {
    setWindowVisible(win, true);
    win.focus();
  }
}

function fitAndCenter(win: Window) {
  if (win.closed) return;
  win.sizeToContent();
  centerOnOpener(win);
}

function setWindowVisible(win: Window, visible: boolean) {
  try {
    (win as any).docShell.treeOwner.QueryInterface(Ci.nsIBaseWindow).visibility = visible;
  } catch (error) {
    ztoolkit.log('Failed to set dialog visibility', error);
  }
}

/** Centers over the Zotero window, like native dialogs, kept within that screen's work area. */
function centerOnOpener(win: Window) {
  const parent = Zotero.getMainWindow();
  const screen = (parent ?? win).screen as Screen & { availLeft: number; availTop: number };
  const centerX = parent
    ? parent.screenX + parent.outerWidth / 2
    : screen.availLeft + screen.availWidth / 2;
  const centerY = parent
    ? parent.screenY + parent.outerHeight / 2
    : screen.availTop + screen.availHeight / 2;
  const clamp = (value: number, min: number, size: number, avail: number) =>
    Math.round(Math.max(min, Math.min(value, min + avail - size)));
  win.moveTo(
    clamp(centerX - win.outerWidth / 2, screen.availLeft, win.outerWidth, screen.availWidth),
    clamp(centerY - win.outerHeight / 2, screen.availTop, win.outerHeight, screen.availHeight),
  );
}

/**
 * On Gecko ≥ 140 ztoolkit opens each <select>'s list as a menupopup at coordinates it computes
 * itself. On macOS it adds the window's screen position to coordinates Gecko already treats as
 * window-relative, so the list lands far from the field, usually pinned to a screen corner.
 * Take over the click and open a popup anchored to the select instead. Older Gecko gets
 * ztoolkit's in-page dropdown (no body-level menupopups), which is positioned correctly.
 */
function anchorSelectPopups(doc: Document) {
  const toolkitPopups = doc.querySelectorAll('body > menupopup');
  if (!toolkitPopups.length) return;
  toolkitPopups.forEach((popup: Element) => popup.remove());

  let current: XULPopupElement | null = null;
  // Focus stays on the select while its list is open; keys then belong to the list.
  const isOpen = () => !!current && current.state !== 'closed';
  const open = (select: HTMLSelectElement) => {
    // Drops a popup that never opened (e.g. the window was inactive), so it can't linger.
    current?.remove();
    current = openSelectPopup(select);
  };

  // Capture on the document runs before ztoolkit's own listener on the select.
  doc.addEventListener(
    'click',
    (event: Event) => {
      const select = asSelect(event.target);
      if (!select || (event as MouseEvent).button !== 0) return;
      event.stopPropagation();
      open(select);
    },
    true,
  );
  doc.addEventListener(
    'keydown',
    (e: Event) => {
      const event = e as KeyboardEvent;
      const select = asSelect(event.target);
      const opens =
        event.key === ' ' ||
        event.key === 'Enter' ||
        event.key === 'F4' ||
        (event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp'));
      if (!select || !opens || isOpen()) return;
      event.preventDefault();
      event.stopPropagation();
      open(select);
    },
    true,
  );
}

function asSelect(target: EventTarget | null): HTMLSelectElement | null {
  const el = target as Element | null;
  return el?.localName === 'select' && el.namespaceURI === HTML_NS
    ? (el as HTMLSelectElement)
    : null;
}

function openSelectPopup(select: HTMLSelectElement) {
  const doc = select.ownerDocument!;
  const popup = doc.createXULElement('menupopup') as XULPopupElement;
  for (const option of Array.from(select.options) as HTMLOptionElement[]) {
    const item = doc.createXULElement('menuitem');
    item.setAttribute('value', option.value);
    item.setAttribute('label', option.label);
    item.setAttribute('type', 'radio');
    if (option.selected) item.setAttribute('checked', 'true');
    // XUL custom elements aren't registered in about:blank, so add the children MozMenuItem
    // would otherwise render.
    const icon = doc.createElementNS(HTML_NS, 'img');
    icon.className = 'menu-icon';
    const text = menuLabel(doc, 'menu-text');
    text.setAttribute('value', option.label);
    const highlightable = menuLabel(doc, 'menu-highlightable-text');
    highlightable.textContent = option.label;
    item.append(icon, text, highlightable, menuLabel(doc, 'menu-accel'));
    popup.append(item);
  }
  popup.addEventListener('command', (event: Event) => {
    const value = (event.target as Element).getAttribute('value');
    if (value !== null) select.value = value;
  });
  popup.addEventListener('popuphidden', (event: Event) => {
    if (event.target !== popup) return;
    popup.remove();
    select.focus();
  });
  doc.body!.append(popup);
  popup.style.minWidth = `${select.getBoundingClientRect().width}px`;
  popup.openPopup(select, 'after_start', 0, 0, false, false);
  return popup;
}

function menuLabel(doc: Document, className: string) {
  const label = doc.createXULElement('label');
  label.className = className;
  label.setAttribute('aria-hidden', 'true');
  if (className !== 'menu-accel') label.setAttribute('crop', 'end');
  return label;
}

export function showDialog({ title, message }: { title: string; message?: string }) {
  const dialog = new ztoolkit.Dialog(3, 4)
    .addCell(0, 0, {
      tag: 'h2',
      properties: {
        innerText: title,
      },
      styles: {
        width: '300px',
      },
    })
    .addCell(1, 0, {
      tag: 'label',
      namespace: 'html',
      properties: {
        innerText: message || '',
      },
      styles: {
        width: '300px',
      },
    })
    .addButton(getString('confirm-yes'), 'confirm');
  dialog.setDialogData({ loadCallback: () => fixDialogWindow(dialog.window) });
  openDialog(dialog, title);
}
