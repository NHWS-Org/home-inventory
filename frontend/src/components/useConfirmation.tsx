import { useEffect, useRef, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';

type Options = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
};

export function useConfirmation() {
  const [options, setOptions] = useState<Options | null>(null);
  const pending = useRef<((result: boolean | null) => void) | null>(null);

  useEffect(() => () => {
    pending.current?.(null);
    pending.current = null;
  }, []);

  function confirm(next: Options): Promise<boolean | null> {
    if (pending.current) return Promise.resolve(null);
    return new Promise(resolve => {
      pending.current = resolve;
      setOptions(next);
    });
  }

  function finish(result: boolean | null) {
    const resolve = pending.current;
    pending.current = null;
    setOptions(null);
    resolve?.(result);
  }

  const dialog = options && <ConfirmDialog
    open
    {...options}
    onClose={() => finish(null)}
    onCancel={() => finish(false)}
    onConfirm={() => finish(true)}
  />;

  return { confirm, dialog };
}
