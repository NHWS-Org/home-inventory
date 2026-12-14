import type { ReactNode } from 'react';

export default function FeedbackMessage({ type, children }: { type: 'success' | 'error'; children: ReactNode }) {
  return (
    <p role={type === 'error' ? 'alert' : 'status'} className={`rounded-xl p-3 text-sm ${
      type === 'error'
        ? 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200'
        : 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200'
    }`}>
      {children}
    </p>
  );
}
