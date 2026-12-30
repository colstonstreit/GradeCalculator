import { useEffect, useId, useRef, type ReactNode } from "react";
import { CloseIcon } from "./Icons";
import styles from "./Dialog.module.css";

interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children?: ReactNode;
  /** Buttons for the footer. */
  actions?: ReactNode;
  /** Wrap the body in a form; Enter submits. Gets the form, so its fields can be read. */
  onSubmit?: (form: HTMLFormElement) => void;
  dismissable?: boolean;
}

/** A small accessible modal built on the native <dialog> element. */
export function Dialog({ open, title, onClose, children, actions, onSubmit, dismissable = true }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const body = (
    <>
      <div className={styles.head}>
        <h2 id={titleId}>{title}</h2>
        {dismissable && (
          <button type="button" className="iconBtn" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        )}
      </div>
      <div className={styles.body}>{children}</div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </>
  );

  return (
    // Clicking the backdrop is an extra for the mouse; Escape (onCancel) and the Close button do the same
    // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      // Screen readers announce the dialog by its title
      aria-labelledby={titleId}
      className={styles.dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissable) onClose();
      }}
      onClick={(e) => {
        // Clicking the backdrop (the dialog element itself) closes it
        if (dismissable && e.target === ref.current) onClose();
      }}
    >
      {onSubmit ? (
        <form
          className={styles.inner}
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(e.currentTarget);
          }}
        >
          {body}
        </form>
      ) : (
        <div className={styles.inner}>{body}</div>
      )}
    </dialog>
  );
}
