import { Menu, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { ApiStatus, SystemCapabilities, View } from '../../types';

interface HeaderProps {
  activeView: View;
  apiStatus: ApiStatus;
  capabilities: SystemCapabilities | null;
  onMenu: () => void;
  onCheckHealth: () => void;
}

const titles: Record<View, string> = {
  generator: 'Generator',
  keywords: 'Keywords Queue',
  articles: 'Articles Library',
  sites: 'Sites',
  automation: 'Automation',
  settings: 'Settings',
};

export function Header({ activeView, apiStatus, capabilities, onMenu, onCheckHealth }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-[65px] items-center justify-between border-b border-line/80 bg-obsidian/85 px-5 backdrop-blur-xl sm:px-8 lg:px-10">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenu}
          className="rounded-lg border border-line p-2 text-zinc-400 hover:bg-white/5 hover:text-white lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-2 text-xs">
          <span className="hidden text-zinc-600 sm:inline">Workspace</span>
          <span className="hidden text-zinc-700 sm:inline">/</span>
          <span className="font-medium text-zinc-300">{titles[activeView]}</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span
          className="hidden max-w-[260px] truncate rounded-full border border-line bg-white/[0.02] px-3 py-1.5 text-[10px] font-medium text-zinc-500 sm:inline-flex"
          title={capabilities ? `${capabilities.activeProvider} · ${capabilities.model}` : 'Runtime metadata unavailable'}
        >
          {capabilities
            ? `${capabilities.activeProvider} · ${capabilities.storageDriver}`
            : 'Runtime unavailable'}
        </span>
        <button
          type="button"
          onClick={onCheckHealth}
          className="group inline-flex items-center gap-2 rounded-full border border-line bg-white/[0.02] px-3 py-1.5 text-[11px] text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          title="Check API health"
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              apiStatus === 'online' && 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.45)]',
              apiStatus === 'offline' && 'bg-red-400',
              apiStatus === 'checking' && 'animate-pulse bg-amber-400',
            )}
          />
          <span className="hidden sm:inline">
            {apiStatus === 'online' ? 'API operational' : apiStatus === 'offline' ? 'API offline' : 'Checking API'}
          </span>
          <RefreshCw className={cn('h-3 w-3 text-zinc-600 group-hover:text-zinc-300', apiStatus === 'checking' && 'animate-spin')} />
        </button>
      </div>
    </header>
  );
}
