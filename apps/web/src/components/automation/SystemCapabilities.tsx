import { Bot, Braces, Cpu, Database, Image as ImageIcon, Settings2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { SystemCapabilities as SystemCapabilitiesData } from '../../types';

interface SystemCapabilitiesProps {
  capabilities: SystemCapabilitiesData | null;
}

interface CapabilityRowProps {
  icon: LucideIcon;
  label: string;
  value: string;
  dotClass?: string;
}

const providerNames = {
  none: 'None',
  pexels: 'Pexels',
  unsplash: 'Unsplash',
} as const;

function CapabilityRow({ icon: Icon, label, value, dotClass = 'bg-zinc-700' }: CapabilityRowProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="flex shrink-0 items-center gap-2 text-zinc-500"><Icon className="h-3.5 w-3.5 text-zinc-600" /> {label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5 text-right font-medium text-zinc-300">
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotClass)} />
        <span className="max-w-[170px] truncate" title={value}>{value}</span>
      </dd>
    </div>
  );
}

/** Read-only runtime status. Credentials are deliberately absent from this DTO. */
export function SystemCapabilities({ capabilities }: SystemCapabilitiesProps) {
  const provider = capabilities?.imageProvider ?? 'none';
  const imageStatus = !capabilities
    ? 'Unavailable'
    : provider === 'none'
      ? 'Disabled'
      : capabilities.imagesActive
        ? 'Active'
        : 'Key missing';
  const imageActive = Boolean(capabilities?.imagesActive && provider !== 'none');
  const pendingDot = 'animate-pulse bg-zinc-600';

  return (
    <section className="mt-5 rounded-xl border border-line/80 bg-black/20 p-4" aria-label="System capabilities">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
          <Settings2 className="h-3.5 w-3.5 text-zinc-500" /> System capabilities
        </h3>
        <span className="rounded-full border border-line px-2 py-0.5 text-[8px] uppercase tracking-wider text-zinc-600">Read-only</span>
      </div>
      <dl className="mt-4 space-y-3 text-[11px]">
        <CapabilityRow
          icon={Cpu}
          label="Active provider"
          value={capabilities?.activeProvider ?? 'Unavailable'}
          dotClass={capabilities ? 'bg-emerald-400' : pendingDot}
        />
        <CapabilityRow
          icon={Braces}
          label="Model"
          value={capabilities?.model ?? 'Unavailable'}
          dotClass={capabilities ? 'bg-zinc-500' : pendingDot}
        />
        <CapabilityRow
          icon={ImageIcon}
          label="Image provider"
          value={capabilities ? `${providerNames[provider]} · ${imageStatus}` : 'Unavailable'}
          dotClass={!capabilities ? pendingDot : provider !== 'none' && !imageActive ? 'bg-amber-400/70' : imageActive ? 'bg-emerald-400' : 'bg-zinc-600'}
        />
        <CapabilityRow
          icon={Database}
          label="Storage"
          value={capabilities?.storageDriver ?? 'Unavailable'}
          dotClass={capabilities ? 'bg-zinc-500' : pendingDot}
        />
        <CapabilityRow
          icon={Braces}
          label="JSON mode"
          value={capabilities ? (capabilities.jsonMode ? 'Enabled' : 'Disabled') : 'Unavailable'}
          dotClass={capabilities?.jsonMode ? 'bg-emerald-400' : capabilities ? 'bg-zinc-600' : pendingDot}
        />
        <CapabilityRow
          icon={Bot}
          label="Autopilot"
          value={capabilities ? (capabilities.autopilotEnabled ? 'Enabled' : 'Disabled') : 'Unavailable'}
          dotClass={capabilities?.autopilotEnabled ? 'bg-emerald-400' : capabilities ? 'bg-zinc-600' : pendingDot}
        />
      </dl>
      <p className="mt-4 border-t border-line/60 pt-3 text-[9px] leading-4 text-zinc-700">
        Live Worker runtime metadata. API keys and encrypted credentials are never exposed.
      </p>
    </section>
  );
}
