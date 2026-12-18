import { FileText, ListChecks, Search, Sparkles } from 'lucide-react';

const features = [
  { icon: Search, label: 'SEO structured' },
  { icon: ListChecks, label: 'FAQ included' },
  { icon: FileText, label: 'Export ready' },
];

export function PreviewPlaceholder() {
  return (
    <section className="relative flex min-h-[620px] flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-panel">
      <div className="flex h-[57px] items-center justify-between border-b border-line bg-white/[0.015] px-6">
        <div className="flex items-center gap-2 text-sm font-medium text-zinc-300">
          <FileText className="h-4 w-4 text-zinc-600" /> Article preview
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-[10px] text-zinc-600">Waiting for brief</span>
      </div>
      <div className="preview-grid relative flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/[0.07] blur-[80px]" />
        <div className="relative mb-7">
          <div className="absolute inset-0 rotate-6 rounded-2xl border border-accent/10 bg-accent/5" />
          <div className="absolute inset-0 -rotate-3 rounded-2xl border border-accent/15 bg-accent/[0.07]" />
          <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-accent/25 bg-gradient-to-br from-accent/20 to-accent/5 text-accent-light shadow-glow">
            <Sparkles className="h-8 w-8 animate-pulse-soft" strokeWidth={1.5} />
          </div>
        </div>
        <h2 className="relative font-display text-2xl font-semibold tracking-[-0.03em] text-zinc-100">
          A blank page, full of potential.
        </h2>
        <p className="relative mt-3 max-w-sm text-sm leading-6 text-zinc-500">
          Share your keyword and preferences. Your polished, SEO-ready draft will appear here in moments.
        </p>
        <div className="relative mt-8 flex flex-wrap items-center justify-center gap-2">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <span key={feature.label} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-black/20 px-3 py-1.5 text-[11px] text-zinc-500">
                <Icon className="h-3 w-3 text-accent-light/70" /> {feature.label}
              </span>
            );
          })}
        </div>
      </div>
      <div className="border-t border-line px-6 py-4 text-center text-[10px] text-zinc-700">
        Semantic HTML · Metadata · Tags · FAQs · Markdown export
      </div>
    </section>
  );
}
