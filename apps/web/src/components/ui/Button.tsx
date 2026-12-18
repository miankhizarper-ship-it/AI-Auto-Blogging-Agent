import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  children: ReactNode;
}

const variants = {
  primary:
    'bg-accent text-white shadow-[0_8px_24px_rgba(139,92,246,0.22)] hover:bg-accent-light hover:shadow-[0_10px_30px_rgba(139,92,246,0.3)] focus-visible:ring-accent/50',
  secondary:
    'border border-line bg-raised text-zinc-200 hover:border-zinc-600 hover:bg-zinc-800 focus-visible:ring-zinc-500/40',
  ghost: 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 focus-visible:ring-zinc-500/40',
  danger:
    'border border-red-500/20 bg-red-500/10 text-red-300 hover:bg-red-500/20 focus-visible:ring-red-500/40',
};

const sizes = {
  sm: 'min-h-8 px-3 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'min-h-10 px-4 py-2.5 text-sm rounded-xl gap-2',
  lg: 'min-h-12 px-5 py-3 text-sm rounded-xl gap-2',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant = 'primary',
    size = 'md',
    isLoading = false,
    disabled,
    children,
    type = 'button',
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {isLoading && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
});
