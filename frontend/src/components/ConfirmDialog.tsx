import AppDialog from './AppDialog';
import { adminButton } from './adminStyles';

type Props = {
  open: boolean;
  title: string;
  message: string;
  onClose: () => void;
  onConfirm: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  onCancel?: () => void;
  confirmDisabled?: boolean;
};

export default function ConfirmDialog({ open, title, message, onClose, onConfirm, confirmLabel = 'Elimina', cancelLabel = 'Annulla', onCancel, confirmDisabled = false }: Props) {
  return (
    <AppDialog open={open} onClose={onClose} title={title} layer="confirmation">
      <p className="whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">{message}</p>
      <div className="flex justify-end gap-2">
        <button type="button" className={adminButton.secondary} onClick={onCancel ?? onClose}>{cancelLabel}</button>
        <button type="button" className={adminButton.dangerSolid} disabled={confirmDisabled} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </AppDialog>
  );
}
