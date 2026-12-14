import { Dialog } from "@headlessui/react";
import type { ReactNode } from "react";
import { FiX } from "react-icons/fi";
import { useBottomSheetDrag } from "./useBottomSheetDrag";

type Props = {
  title: string;
  subtitle: string;
  details?: string;
  onClose: () => void;
  children: ReactNode;
};

export default function EditorDrawer({ title, subtitle, details, onClose, children }: Props) {
  const drag = useBottomSheetDrag(onClose);
  return <Dialog open onClose={onClose} className="relative z-[80]">
    <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-[1px]" aria-hidden="true" />
    <div className="fixed inset-0 flex items-end justify-center md:items-stretch md:justify-end">
      <Dialog.Panel
        style={{ transform: `translateY(${drag.offset}px)`, transition: drag.isDragging ? "none" : "transform 220ms ease-out" }}
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white text-gray-900 shadow-2xl dark:bg-gray-900 dark:text-white md:h-full md:max-h-none md:max-w-[600px] md:rounded-none md:rounded-l-2xl"
      >
        <button type="button" aria-label="Chiudi o trascina verso il basso" {...drag.gripProps} className="mx-auto mt-3 flex h-11 w-16 shrink-0 touch-none items-center justify-center md:hidden"><span className="h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600" /></button>
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-700 md:px-7">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{subtitle}</p>
            <Dialog.Title className="mt-1 truncate text-xl font-bold">{title}</Dialog.Title>
            {details && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{details}</p>}
          </div>
          <button type="button" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800" onClick={onClose} aria-label="Chiudi editor"><FiX /></button>
        </header>
        {children}
      </Dialog.Panel>
    </div>
  </Dialog>;
}
