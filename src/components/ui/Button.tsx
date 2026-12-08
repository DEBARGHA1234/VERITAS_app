import type { ButtonHTMLAttributes } from "react";

const VARIANTS = {
  primary: "bg-pink text-plum font-semibold hover:opacity-90",
  secondary: "bg-purple text-white font-medium hover:opacity-90",
  ghost: "bg-white text-plum border border-border-plum hover:bg-lav font-medium",
} as const;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANTS;
  reason?: string;
};

export function Button({ variant = "ghost", reason, disabled, className = "", children, title, ...rest }: Props) {
  const isDisabled = disabled || Boolean(reason);
  return (
    <button
      {...rest}
      disabled={isDisabled}
      title={reason ?? title}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-opacity disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${VARIANTS[variant]} ${className}`}
    >
      {children}
    </button>
  );
}
