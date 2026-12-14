import { useState } from 'react';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import type { ReactNode } from 'react';
import { adminControl } from './adminStyles';

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-8 sm:py-12">
      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-900 sm:p-8">
        <h1 className="mb-6 text-center text-2xl font-bold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export function PasswordField({ id, label, value, onChange, autoComplete, disabled, describedBy, required = false }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  disabled?: boolean;
  describedBy?: string;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const action = `${visible ? 'Nascondi' : 'Mostra'} ${label.toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}{required && <span className="text-red-500"> *</span>}</label>
      <div className="relative">
        <input id={id} type={visible ? 'text' : 'password'} value={value}
          onChange={event => onChange(event.target.value)} autoComplete={autoComplete}
          disabled={disabled} aria-describedby={describedBy} required={required}
          className={`${adminControl} pr-12 disabled:cursor-not-allowed disabled:opacity-60`} />
        <button type="button" onClick={() => setVisible(previous => !previous)}
          aria-label={action} title={action} disabled={disabled}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-gray-500 hover:text-gray-700 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60 dark:text-gray-400 dark:hover:text-gray-200">
          {visible ? <FiEyeOff className="h-5 w-5" aria-hidden="true" /> : <FiEye className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
