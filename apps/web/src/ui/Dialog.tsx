import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Notice } from "./Notice";

export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = panel.current?.querySelector<HTMLElement>(
      "button, input, select, textarea, [href]",
    );
    focusable?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose]);

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        ref={panel}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDangerDialog({
  title,
  body,
  checkboxLabel,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  body: string;
  checkboxLabel: string;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const checkId = useId();

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="stack">
        {error ? <Notice>{error}</Notice> : null}
        <p>{body}</p>
        <label className="check-row" htmlFor={checkId}>
          <input
            id={checkId}
            type="checkbox"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />
          {checkboxLabel}
        </label>
        <div className="dialog-actions">
          <button className="secondary" type="button" onClick={onClose}>
            Volver
          </button>
          <button className="primary" type="button" disabled={!checked || busy} onClick={onConfirm}>
            {busy ? "Guardando…" : confirmLabel}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
