/**
 * One modal shell (Escape, focus return, dialog roles) and one tab strip.
 * Brief 34 / DUPLICATION.md D19 — extend this file; do not add a second copy.
 */
import {
  createElement,
  useEffect,
  useId,
  useRef,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';

export type ModalCloseFn = () => void;

type ModalStackEntry = {
  id: number;
  onClose: ModalCloseFn;
};

let nextModalId = 1;
const modalStack: ModalStackEntry[] = [];

/** @internal vitest */
export function __resetModalStackForTests(): void {
  modalStack.length = 0;
  nextModalId = 1;
}

/** @internal vitest — stack order for Escape (top = last). */
export function __modalStackIdsForTests(): number[] {
  return modalStack.map((e) => e.id);
}

export function pushModal(onClose: ModalCloseFn): number {
  const id = nextModalId++;
  modalStack.push({ id, onClose });
  return id;
}

export function popModal(id: number): void {
  const i = modalStack.findIndex((e) => e.id === id);
  if (i >= 0) modalStack.splice(i, 1);
}

/** Close only the top modal. Returns true when a close ran. */
export function closeTopModal(): boolean {
  const top = modalStack[modalStack.length - 1];
  if (!top) return false;
  top.onClose();
  return true;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined') return false;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

/** Document Escape handler — only the top registered modal closes. */
export function handleModalEscapeKey(event: KeyboardEvent): boolean {
  if (event.key !== 'Escape') return false;
  if (modalStack.length === 0) return false;
  if (isEditableTarget(event.target) && event.defaultPrevented) return false;
  event.preventDefault();
  event.stopPropagation();
  return closeTopModal();
}

export type UseModalShellOptions = {
  onClose: ModalCloseFn;
  /** When false, the shell does not register (e.g. while a window is closed). Default true. */
  open?: boolean;
  /** Optional stable id for aria-labelledby; generated when omitted. */
  titleId?: string;
};

export type UseModalShellResult = {
  shellRef: RefObject<HTMLDivElement>;
  titleId: string;
  /** Spread onto the overlay; attach `ref={shellRef}` separately. */
  dialogProps: HTMLAttributes<HTMLDivElement> & {
    role: 'dialog';
    'aria-modal': true;
    'aria-labelledby': string;
  };
};

/**
 * Escape closes the top modal; focus returns to the opener on unmount.
 * Spread `dialogProps` on the overlay (or the dialog panel).
 */
export function useModalShell({
  onClose,
  open = true,
  titleId: titleIdOpt,
}: UseModalShellOptions): UseModalShellResult {
  const shellRef = useRef<HTMLDivElement>(null);
  const generatedId = useId();
  const titleId = titleIdOpt ?? `sgm-modal-title-${generatedId.replace(/:/g, '')}`;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const id = pushModal(() => onCloseRef.current());

    const onKeyDown = (event: KeyboardEvent) => {
      handleModalEscapeKey(event);
    };
    document.addEventListener('keydown', onKeyDown, true);

    // Move focus into the dialog when possible (APG: initial focus inside).
    const focusTimer = window.setTimeout(() => {
      const root = shellRef.current;
      if (!root) return;
      const preferred =
        root.querySelector<HTMLElement>('[data-modal-initial-focus]') ||
        root.querySelector<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
      preferred?.focus();
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown, true);
      popModal(id);
      if (previous && typeof previous.focus === 'function') {
        previous.focus();
      }
    };
  }, [open]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      handleModalEscapeKey(event.nativeEvent);
    }
  };

  return {
    shellRef,
    titleId,
    dialogProps: {
      role: 'dialog',
      'aria-modal': true,
      'aria-labelledby': titleId,
      onKeyDown,
    },
  };
}

/** Escape closes an open overlay drawer. Desktop pinned drawers stay put because `open` is false. */
export function useDrawerEscape(open: boolean, onClose: ModalCloseFn): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const id = pushModal(() => onCloseRef.current());
    const onKeyDown = (event: KeyboardEvent) => {
      handleModalEscapeKey(event);
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      popModal(id);
    };
  }, [open]);
}

export type ModalTab = {
  id: string;
  label: string;
  icon?: ReactNode;
};

export type ModalTabStripProps = {
  tabs: ModalTab[];
  activeId: string;
  onChange: (id: string) => void;
  /** Top nav (Settings) vs bottom bar (Adventurer). */
  variant?: 'nav' | 'footer';
  'aria-label'?: string;
  className?: string;
};

/**
 * One tab strip for Settings / Adventurer — all tabs stay in view at desktop width
 * (wrap instead of clipping behind overflow-x scroll).
 */
export function ModalTabStrip({
  tabs,
  activeId,
  onChange,
  variant = 'nav',
  'aria-label': ariaLabel = 'Tabs',
  className = '',
}: ModalTabStripProps): ReactElement {
  if (variant === 'footer') {
    return createElement(
      'div',
      {
        role: 'tablist',
        'aria-label': ariaLabel,
        className:
          `z-20 flex w-full shrink-0 flex-wrap border-t border-slate-800 bg-slate-950 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${className}`.trim(),
      },
      tabs.map((tab) => {
        const on = activeId === tab.id;
        return createElement(
          'button',
          {
            key: tab.id,
            type: 'button',
            role: 'tab',
            'aria-selected': on,
            onClick: () => onChange(tab.id),
            className: `flex min-w-0 flex-1 flex-col items-center gap-1 border-t-2 px-1 py-2.5 text-xs transition-colors sm:min-w-[4.5rem] ${
              on
                ? 'sgm-info-tab-on'
                : 'border-transparent text-slate-500 hover:bg-slate-800/30 hover:text-slate-300'
            }`,
          },
          tab.icon,
          createElement(
            'span',
            { className: 'max-w-full truncate text-center text-[9px] sm:text-xs' },
            tab.label
          )
        );
      })
    );
  }

  return createElement(
    'nav',
    {
      'aria-label': ariaLabel,
      role: 'tablist',
      className:
        `flex w-full shrink-0 flex-wrap gap-1 border-b border-slate-700 bg-slate-950/60 px-3 py-2 ${className}`.trim(),
    },
    tabs.map((tab) => {
      const on = activeId === tab.id;
      return createElement(
        'button',
        {
          key: tab.id,
          type: 'button',
          role: 'tab',
          'aria-selected': on,
          onClick: () => onChange(tab.id),
          className: `min-w-0 flex-1 rounded-md px-2 py-2 text-center text-xs font-medium transition-colors sm:px-3 ${
            on
              ? 'bg-crimson-600 text-white'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`,
        },
        tab.label
      );
    })
  );
}
