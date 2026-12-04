/**
 * In-app replacements for window.confirm / window.prompt. The browser draws its own pop-ups at
 * the top of the window in its own style; these are centred and match the app. Call them from
 * anywhere (no hook needed): `if (!(await askConfirm('Delete it?', { danger: true }))) return;`.
 * <DialogHost /> is mounted once at the root (main.tsx) and shows one dialog at a time.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import { Button } from './ui';

interface ConfirmOptions {
  title?: string;
  /** Label of the main button (default "OK"). */
  confirmLabel?: string;
  cancelLabel?: string;
  /** A destructive action: the main button is red. */
  danger?: boolean;
}

interface TextOptions extends Omit<ConfirmOptions, 'danger'> {
  defaultValue?: string;
  /** Show the value for copying only (no editing). */
  readOnly?: boolean;
  multiline?: boolean;
}

type Request =
  | { kind: 'confirm'; message: string; options: ConfirmOptions; resolve: (ok: boolean) => void }
  | { kind: 'text'; message: string; options: TextOptions; resolve: (v: string | null) => void };

let queue: Request[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const push = (r: Request) => {
  queue = [...queue, r];
  emit();
};
const shift = () => {
  queue = queue.slice(1);
  emit();
};

/** Resolves true on confirm, false on cancel, Escape or a click outside. */
export function askConfirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  return new Promise((resolve) => push({ kind: 'confirm', message, options, resolve }));
}

/** Resolves the entered text, or null when cancelled. */
export function askText(message: string, options: TextOptions = {}): Promise<string | null> {
  return new Promise((resolve) => push({ kind: 'text', message, options, resolve }));
}

export function DialogHost(): ReactElement | null {
  const current = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => queue[0] ?? null,
  );
  return current ? <Dialog key={queueKey(current)} request={current} /> : null;
}

const keys = new WeakMap<Request, number>();
let nextKey = 0;
const queueKey = (r: Request) => {
  if (!keys.has(r)) keys.set(r, (nextKey += 1));
  return keys.get(r) as number;
};

function Dialog({ request }: { request: Request }): ReactElement {
  const { options } = request;
  const text = request.kind === 'text' ? request.options : null;
  const [value, setValue] = useState(text?.defaultValue ?? '');
  const mainButton = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  const finish = (ok: boolean) => {
    if (request.kind === 'confirm') request.resolve(ok);
    else request.resolve(ok ? value : null);
    shift();
  };

  useEffect(() => {
    // Focus the field (selected, ready to copy or type over) or else the main button.
    if (field.current) {
      field.current.focus();
      field.current.select();
    } else mainButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      }
    };
    // Capture, so an open Modal underneath does not also close on this Escape.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const danger = request.kind === 'confirm' && request.options.danger;
  const title =
    options.title ?? (text ? (text.readOnly ? 'Copy' : 'Enter a value') : 'Please confirm');
  const fieldClass =
    'mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && finish(false)}
    >
      <form
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="app-dialog-title"
        aria-describedby="app-dialog-message"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        onSubmit={(e) => {
          e.preventDefault();
          finish(true);
        }}
      >
        <h2 id="app-dialog-title" className="text-lg font-semibold text-slate-900">
          {title}
        </h2>
        <p id="app-dialog-message" className="mt-2 whitespace-pre-line text-sm text-slate-600">
          {request.message}
        </p>
        {text &&
          (text.multiline ? (
            <textarea
              ref={field}
              rows={3}
              value={value}
              readOnly={text.readOnly}
              onChange={(e) => setValue(e.target.value)}
              className={fieldClass}
            />
          ) : (
            <input
              ref={field}
              value={value}
              readOnly={text.readOnly}
              onChange={(e) => setValue(e.target.value)}
              className={`${fieldClass} ${text.readOnly ? 'font-mono' : ''}`}
            />
          ))}
        <div className="mt-6 flex justify-end gap-2">
          {!text?.readOnly && (
            <Button onClick={() => finish(false)}>{options.cancelLabel ?? 'Cancel'}</Button>
          )}
          <Button
            ref={mainButton}
            type="submit"
            variant="primary"
            className={danger ? 'bg-red-600 hover:bg-red-700' : undefined}
          >
            {options.confirmLabel ?? (text?.readOnly ? 'Done' : 'OK')}
          </Button>
        </div>
      </form>
    </div>
  );
}
