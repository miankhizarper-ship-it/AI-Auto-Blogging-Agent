import { useCallback, useEffect, useRef, useState } from 'react';
import { copyText } from '../lib/utils';

export function useCopyToClipboard(resetAfter = 1800) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(
    async (id: string, text: string) => {
      await copyText(text);
      setCopiedId(id);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopiedId(null), resetAfter);
    },
    [resetAfter],
  );

  return { copiedId, copy };
}
