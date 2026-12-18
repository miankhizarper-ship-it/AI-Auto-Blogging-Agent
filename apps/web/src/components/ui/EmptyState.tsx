import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center px-6 text-center ${
        compact ? 'py-10' : 'min-h-[360px] py-16'
      }`}
    >
      <div className="relative mb-5">
        <div className="absolute inset-0 rounded-2xl bg-accent/20 blur-2xl" />
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/20 bg-accent/10 text-accent-light">
          <Icon className="h-6 w-6" strokeWidth={1.7} />
        </div>
      </div>
      <h3 className="font-display text-lg font-semibold text-zinc-100">{title}</h3>
      <p className="mt-2 max-w-sm text-sm leading-6 text-zinc-500">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
