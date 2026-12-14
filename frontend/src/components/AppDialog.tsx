import { Dialog } from '@headlessui/react';
import type { ReactNode } from 'react';
import { useBottomSheetDrag } from './useBottomSheetDrag';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: 'md' | 'lg' | 'xl' | '2xl';
  layer?: 'standard' | 'confirmation';
  scrollable?: boolean;
  closeLabel?: string;
  closeDisabled?: boolean;
  description?: ReactNode;
  footer?: ReactNode;
};

const widths = { md: 'sm:max-w-md', lg: 'sm:max-w-lg', xl: 'sm:max-w-xl', '2xl': 'sm:max-w-2xl' };

export default function AppDialog({ open, onClose, title, children, size = 'md', layer = 'standard', scrollable = false, closeLabel, closeDisabled = false, description, footer }: Props) {
  const drag = useBottomSheetDrag(onClose);
  return (
    <Dialog open={open} onClose={onClose} className={`relative ${layer === 'confirmation' ? 'z-[90]' : 'z-[70]'}`}>
      <div className="fixed inset-0 bg-black/40" aria-hidden="true" />
      <div className="fixed inset-0 flex items-end justify-center sm:items-center sm:p-4">
        <Dialog.Panel
          style={{ transform: `translateY(${drag.offset}px)`, transition: drag.isDragging ? 'none' : 'transform 220ms ease-out' }}
          className={`max-h-[90dvh] w-full rounded-t-3xl bg-white text-gray-900 shadow-2xl dark:bg-gray-900 dark:text-white ${widths[size]} sm:rounded-2xl ${
            scrollable
              ? 'flex flex-col overflow-hidden'
              : 'space-y-4 overflow-y-auto p-5 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:p-6'
          }`}
        >
          <div className={scrollable ? 'shrink-0 border-b border-gray-200 px-4 pb-3 pt-2 dark:border-gray-700 sm:px-6 sm:pt-4' : undefined}>
            <button type="button" aria-label="Chiudi o trascina verso il basso" {...drag.gripProps} className="mx-auto mb-3 flex h-8 w-16 touch-none items-center justify-center sm:hidden">
              <span className="h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600" aria-hidden="true" />
            </button>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
                {description}
              </div>
              {closeLabel && <button type="button" onClick={onClose} disabled={closeDisabled} aria-label={closeLabel} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-2xl text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-800">×</button>}
            </div>
          </div>
          {scrollable ? <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">{children}</div> : children}
          {footer && <div className="shrink-0 border-t border-gray-200 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] dark:border-gray-700 sm:pb-4">{footer}</div>}
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
