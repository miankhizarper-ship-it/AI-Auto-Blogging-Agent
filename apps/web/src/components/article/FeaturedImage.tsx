import { useState } from 'react';
import { Camera, ExternalLink } from 'lucide-react';
import { safeHttpUrl } from '../../lib/utils';
import type { FeaturedImage as FeaturedImageData } from '../../types';

const providerNames = {
  pexels: 'Pexels',
  unsplash: 'Unsplash',
} as const;

interface FeaturedImageProps {
  image: FeaturedImageData;
}

/** Safe, responsive article artwork with subtle provider/creator attribution. */
export function FeaturedImage({ image }: FeaturedImageProps) {
  const url = safeHttpUrl(image.url);
  const creditUrl = safeHttpUrl(image.creditUrl);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!url || failedUrl === url) return null;

  const providerName = providerNames[image.provider];
  const attribution = image.creditName ? (
    <>Photo by <span className="font-medium text-zinc-100">{image.creditName}</span></>
  ) : `Photo via ${providerName}`;

  return (
    <figure className="relative m-0 overflow-hidden border-b border-line bg-black/40">
      <div className="aspect-[16/9] max-h-[440px] w-full sm:aspect-[16/7]">
        <img
          src={url}
          alt={image.alt}
          loading="eager"
          decoding="async"
          onError={() => setFailedUrl(url)}
          className="h-full w-full object-cover"
        />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/5" />
      <figcaption className="absolute bottom-3 left-3 right-3 flex justify-end sm:bottom-4 sm:right-4">
        <span className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-full border border-white/15 bg-black/65 px-3 py-1.5 text-[10px] text-zinc-300 shadow-lg backdrop-blur-md">
          <Camera className="h-3 w-3 shrink-0 text-violet-300" aria-hidden="true" />
          <span className="min-w-0 truncate">
            {creditUrl ? (
              <a
                href={creditUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 rounded-sm transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
              >
                {attribution}<ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              </a>
            ) : attribution}
          </span>
          {image.creditName && (
            <span className="hidden rounded-full border border-white/10 px-1.5 py-0.5 text-[8px] uppercase tracking-wider text-zinc-500 sm:inline">
              {providerName}
            </span>
          )}
        </span>
      </figcaption>
    </figure>
  );
}
