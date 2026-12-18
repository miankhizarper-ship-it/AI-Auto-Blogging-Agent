import type { ReactNode } from 'react';
import type { ArticleStatus, KeywordStatus } from '../../types';
import { cn } from '../../lib/utils';

const keywordStyles: Record<KeywordStatus, string> = {
  pending: 'border-amber-400/20 bg-amber-400/10 text-amber-300',
  generating: 'border-violet-400/20 bg-violet-400/10 text-violet-300',
  published: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
  failed: 'border-red-400/20 bg-red-400/10 text-red-300',
};

const articleStyles: Record<ArticleStatus, string> = {
  draft: 'border-zinc-600/50 bg-zinc-500/10 text-zinc-300',
  published: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
};

const dotStyles: Record<string, string> = {
  pending: 'bg-amber-400',
  generating: 'bg-violet-400 animate-pulse',
  published: 'bg-emerald-400',
  failed: 'bg-red-400',
  draft: 'bg-zinc-400',
};

interface StatusBadgeProps {
  status: KeywordStatus | ArticleStatus;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const styles = status === 'draft' || status === 'published' ? articleStyles[status] : keywordStyles[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize leading-none',
        styles,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', dotStyles[status])} />
      {status}
    </span>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-md border border-accent/15 bg-accent/[0.08] px-2.5 py-1 text-xs font-medium text-violet-300">
      {children}
    </span>
  );
}
