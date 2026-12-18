import { Sparkles } from 'lucide-react';
import { cn } from '../../lib/utils';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-violet-500 to-purple-700 shadow-[0_8px_24px_rgba(139,92,246,0.25)]">
        <div className="absolute -right-2 -top-2 h-5 w-5 rounded-full bg-white/20 blur-md" />
        <Sparkles className="relative h-5 w-5 text-white" strokeWidth={2} />
      </div>
      {!compact && (
        <div className="min-w-0">
          <div className="font-display text-[17px] font-bold tracking-[-0.03em] text-white">
            AutoBlog <span className="text-accent-light">AI</span>
          </div>
          <div className={cn('mt-0.5 text-[9px] font-semibold uppercase tracking-[0.22em] text-zinc-600')}>
            Content engine
          </div>
        </div>
      )}
    </div>
  );
}
