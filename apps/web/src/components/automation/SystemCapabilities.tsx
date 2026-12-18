import { Bot, Image as ImageIcon, Settings2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { SystemCapabilities as SystemCapabilitiesData } from '../../types';

interface SystemCapabilitiesProps {
  capabilities: SystemCapabilitiesData | null;
}

const providerNames = {
  none: 'None',
  pexels: 'Pexels',
  unsplash: 'Unsplash',
} as const;

/** Read-only runtime status. Credentials are deliberately absent from this DTO. */
export function SystemCapabilities({ capabilities }: SystemCapabilitiesProps) {
  const provider = capabilities?.imageProvider ?? 'none';
  const imageStatus = !capabilities
    ? 'Checking…'
    : provider === 'none'
      ? 'Disabled'
      : capabilities.imagesActive
        ? 'Active'
        : 'Key missing';
  const imageActive = Boolean(capabilities?.imagesActive && provider !== 'none');

  return (
    <section className="mt-5 rounded-xl border border-line/80 bg-black/20 p-4" aria-label="System capabilities">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
          <Settings2 className="h-3.5 w-3.5 text-zinc-500" /> System capabilities
        </h3>
        <span className="rounded-full border border-line px-2 py-0.5 text-[8px] uppercase tracking-wider text-zinc-600">Read-only</span>
      </div>
      <dl className="mt-4 space-y-3 text-[11px]">
        <div className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-2 text-zinc-500"><ImageIcon className="h-3.5 w-3.5 text-zinc-600" /> Image provider</dt>
          <dd className="flex items-center gap-1.5 text-right font-medium text-zinc-300">
            <span className={cn(
              'h-1.5 w-1.5 rounded-full',
              !capabilities && 'animate-pulse bg-zinc-600',
              capabilities && (provider === 'none'
                ? 'bg-zinc-600'
                : imageActive ? 'bg-emerald-400' : 'bg-amber-400/70'),
            )} />
            {capabilities ? providerNames[provider] : 'Provider'} · {imageStatus}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-2 text-zinc-500"><Bot className="h-3.5 w-3.5 text-zinc-600" /> Autopilot</dt>
          <dd className={cn(
            'rounded-full border px-2 py-0.5 text-[9px] font-medium',
            capabilities?.autopilotEnabled
              ? 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300'
              : 'border-line bg-white/[0.02] text-zinc-500',
          )}>
            {!capabilities ? 'Checking…' : capabilities.autopilotEnabled ? 'Enabled' : 'Disabled'}
          </dd>
        </div>
      </dl>
      <p className="mt-4 border-t border-line/60 pt-3 text-[9px] leading-4 text-zinc-700">
        Managed with Worker environment variables. API keys are never exposed.
      </p>
    </section>
  );
}
