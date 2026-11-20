import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { AlertCircle, X } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  error?: string | null;
  initialFocusRef?: RefObject<HTMLElement | null>;
  maxWidthClass?: string;
  children: ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  error,
  initialFocusRef,
  maxWidthClass,
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const didNotifyCloseRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      didNotifyCloseRef.current = false;
      if (!dialog.open) {
        dialog.showModal();
        const frame = requestAnimationFrame(() => {
          initialFocusRef?.current?.focus();
        });
        return () => cancelAnimationFrame(frame);
      }
    } else if (dialog.open) {
      didNotifyCloseRef.current = true;
      dialog.returnValue = '';
      dialog.close();
    }
  }, [open, initialFocusRef]);

  function handleDismiss(e: SyntheticEvent<HTMLDialogElement>) {
    e.currentTarget.returnValue = '';
    if (!didNotifyCloseRef.current) {
      didNotifyCloseRef.current = true;
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      {...({ closedby: 'closerequest' } as Record<string, string>)}
      onCancel={handleDismiss}
      onClose={handleDismiss}
      className={maxWidthClass ? cn(maxWidthClass) : undefined}
    >
      <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-border">
        <div className="min-w-0">
          <h2 id={titleId} className="text-h2 text-foreground">
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="text-sm-pisa text-muted-foreground mt-0.5">
              {description}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ventana"
          className="inline-flex items-center justify-center w-11 h-11 -mr-2 -mt-1 shrink-0 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-6">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 bg-destructive-subtle border border-destructive-border text-destructive-text rounded-lg p-3 text-sm mb-4"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: 'destructive' | 'primary';
  loading?: boolean;
  error?: string | null;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  confirmVariant = 'destructive',
  loading = false,
  error,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      error={error}
      initialFocusRef={cancelRef}
    >
      <div className="flex flex-wrap justify-end gap-3">
        <button
          ref={cancelRef}
          type="button"
          onClick={onClose}
          disabled={loading}
          className="min-h-11 px-4 rounded-lg border border-input-border bg-card text-foreground text-sm font-semibold hover:bg-secondary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={() => void onConfirm()}
          disabled={loading}
          aria-busy={loading || undefined}
          className={cn(
            'min-h-11 px-4 rounded-lg text-sidebar-foreground text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
            confirmVariant === 'destructive'
              ? 'bg-destructive hover:bg-destructive-text'
              : 'bg-primary hover:bg-primary-hover',
          )}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
