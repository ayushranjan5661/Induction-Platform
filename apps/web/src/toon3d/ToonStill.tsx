/**
 * A still picture of the 3D cartoon presenter (thumbnails, card grids, character picker),
 * rendered once and cached by `snapshot.ts`. Shows `fallback` only if WebGL is unavailable.
 */
import type { Emotion } from '@induction/shared';
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { ToonLook } from './looks';
import { toonSnapshot } from './snapshot';

export interface ToonStillProps {
  look: ToonLook;
  emotion?: Emotion;
  portrait?: boolean;
  className?: string;
  label?: string;
  fallback?: ReactNode;
  onFallbackShown?: (shown: boolean) => void;
}

/** Sizes are rounded so near-identical boxes share one cached picture. */
const bucket = (px: number) => Math.max(48, Math.ceil(px / 32) * 32);

export function ToonStill({
  look,
  emotion = 'FRIENDLY',
  portrait = false,
  className,
  label,
  fallback = null,
  onFallbackShown,
}: ToonStillProps): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const notify = useRef(onFallbackShown);
  notify.current = onFallbackShown;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let live = true;
    const r = el.getBoundingClientRect();
    void toonSnapshot(look, {
      emotion,
      portrait,
      width: bucket(r.width || 240),
      height: bucket(r.height || 300),
    }).then((u) => {
      if (!live) return;
      setUrl(u);
      notify.current?.(u === null);
    });
    return () => {
      live = false;
    };
  }, [look, emotion, portrait]);

  return (
    <div ref={box} className={className} role="img" aria-label={label}>
      {url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : url === null ? (
        fallback
      ) : null}
    </div>
  );
}
