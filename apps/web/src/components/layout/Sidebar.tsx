import {
  BookOpenText,
  Bot,
  ChevronRight,
  Globe2,
  ListTodo,
  Settings2,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { SystemCapabilities, View } from '../../types';
import { Logo } from '../ui/Logo';

interface SidebarProps {
  activeView: View;
  onNavigate: (view: View) => void;
  articleCount: number;
  keywordCount: number;
  siteCount: number;
  capabilities: SystemCapabilities | null;
  isOpen: boolean;
  onClose: () => void;
}

const navigation: Array<{ id: View; label: string; description: string; icon: LucideIcon }> = [
  { id: 'generator', label: 'Generator', description: 'Create with AI', icon: Sparkles },
  { id: 'keywords', label: 'Keywords Queue', description: 'Plan your content', icon: ListTodo },
  { id: 'articles', label: 'Articles Library', description: 'Your content', icon: BookOpenText },
  { id: 'sites', label: 'Sites', description: 'Connections & publishing', icon: Globe2 },
  { id: 'automation', label: 'Automation', description: 'Autopilot & run history', icon: Bot },
  { id: 'settings', label: 'Settings', description: 'Credentials & editorial defaults', icon: Settings2 },
];

export function Sidebar({
  activeView,
  onNavigate,
  articleCount,
  keywordCount,
  siteCount,
  capabilities,
  isOpen,
  onClose,
}: SidebarProps) {
  return (
    <>
      <button
        type="button"
        aria-label="Close navigation"
        onClick={onClose}
        className={cn(
          'fixed inset-0 z-40 bg-black/70 backdrop-blur-sm transition-opacity lg:hidden',
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-line bg-[#0d0d0f] transition-transform duration-300 lg:translate-x-0',
          isOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Main navigation"
      >
        <div className="flex h-[81px] items-center justify-between border-b border-line/80 px-6">
          <Logo />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-zinc-500 hover:bg-white/5 hover:text-white lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-4 pb-2 pt-6">
          <div className="flex items-center gap-3 rounded-xl border border-line/80 bg-white/[0.025] p-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-[11px] font-semibold text-zinc-300">
              PW
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-zinc-300">Personal workspace</p>
              <p className="mt-0.5 truncate text-[10px] text-zinc-600">
                {capabilities
                  ? `${capabilities.storageDriver} storage · Autopilot ${capabilities.autopilotEnabled ? 'on' : 'off'}`
                  : 'Runtime metadata unavailable'}
              </p>
            </div>
            <ChevronRight className="h-3.5 w-3.5 text-zinc-600" />
          </div>
        </div>

        <nav className="flex-1 px-4 pt-7">
          <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-600">
            Workspace
          </p>
          <div className="space-y-1.5">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              const count = item.id === 'articles'
                ? articleCount
                : item.id === 'keywords'
                  ? keywordCount
                  : item.id === 'sites'
                    ? siteCount
                    : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'group relative flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                    active
                      ? 'border-accent/20 bg-accent/[0.11] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]'
                      : 'border-transparent text-zinc-500 hover:bg-white/[0.035] hover:text-zinc-200',
                  )}
                >
                  {active && (
                    <span className="absolute -left-4 h-6 w-0.5 rounded-r-full bg-accent shadow-[0_0_12px_#8b5cf6]" />
                  )}
                  <Icon
                    className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-accent-light' : 'text-zinc-600 group-hover:text-zinc-400')}
                    strokeWidth={active ? 2 : 1.8}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">{item.label}</span>
                    <span className={cn('mt-0.5 block text-[10px]', active ? 'text-violet-300/50' : 'text-zinc-700')}>
                      {item.description}
                    </span>
                  </span>
                  {count !== null && count > 0 && (
                    <span className={cn('rounded-md px-1.5 py-0.5 text-[10px] tabular-nums', active ? 'bg-accent/15 text-violet-300' : 'bg-white/5 text-zinc-600')}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="p-4">
          <div className="mb-4 overflow-hidden rounded-xl border border-line/80 bg-gradient-to-br from-accent/[0.08] to-transparent p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
              <Zap className="h-3.5 w-3.5 text-accent-light" />
              Active provider
            </div>
            <p className="mt-2 truncate text-[11px] text-zinc-400">
              {capabilities?.activeProvider ?? 'Provider unavailable'}
            </p>
            <p
              className="mt-1 truncate font-mono text-[9px] text-zinc-600"
              title={capabilities?.model ?? 'Model unavailable'}
            >
              {capabilities?.model ?? 'Model unavailable'}
            </p>
            <div className="mt-3 flex items-center gap-1.5 text-[10px] text-zinc-500">
              <span className={cn(
                'h-1.5 w-1.5 rounded-full',
                capabilities?.jsonMode ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]' : 'bg-zinc-600',
              )} />
              {capabilities
                ? `JSON mode ${capabilities.jsonMode ? 'enabled' : 'disabled'}`
                : 'JSON status unavailable'}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 px-2 text-[10px] text-zinc-700">
            <span>AutoBlog AI</span>
            <span>{capabilities ? `${capabilities.storageDriver} · Live runtime` : 'Runtime unavailable'}</span>
          </div>
        </div>
      </aside>
    </>
  );
}
