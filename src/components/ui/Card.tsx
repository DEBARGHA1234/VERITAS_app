import type { ReactNode } from "react";

export function Card({ title, actions, children, className = "" }: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white rounded-[12px] border border-border-plum p-5 ${className}`}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 mb-4">
          {title && <h2 className="text-base font-semibold text-plum">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
