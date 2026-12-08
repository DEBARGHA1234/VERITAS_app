import type { ReactNode } from "react";

export function Field({ label, htmlFor, error, hint, children }: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-sm font-medium text-plum">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-plum">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs text-plum bg-lav border-l-2 border-pink px-2 py-1 rounded-r">
          {error}
        </p>
      )}
    </div>
  );
}
