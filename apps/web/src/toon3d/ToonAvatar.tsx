/**
 * React wrapper for the 3D cartoon presenter. Takes the same cues as the 2D `Avatar`
 * (emotion, gesture, action, speaking, word), so the player and the scripts need no
 * changes. Without WebGL it renders `fallback` (the 2D character) instead.
 */
import type { Emotion } from '@induction/shared';
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { ActionCue, GestureCue, WordCue } from '../avatar/Avatar';
import { useCue } from '../avatar/useCue';
import type { ToonLook } from './looks';
import { ToonPresenter, type ToonFraming } from './ToonPresenter';

/** Minimum time between scripted gestures, so the hands are not always moving (as in 2D). */
const GESTURE_GAP_MS = 4000;

export interface ToonAvatarProps {
  look: ToonLook;
  emotion?: Emotion;
  gesture?: GestureCue | null;
  action?: ActionCue | null;
  speaking?: boolean;
  word?: WordCue | null;
  className?: string;
  label?: string;
  /** Camera framing: full body (default) or a medium shot. */
  framing?: Exclude<ToonFraming, 'portrait'>;
  /** Which way to face when standing, in radians (positive: toward the viewer's right). */
  facing?: number;
  /** Shown when WebGL is not available. */
  fallback?: ReactNode;
  /** Told whether `fallback` is on screen, so its owner can pause it while hidden. */
  onFallbackShown?: (shown: boolean) => void;
  onReady?: (presenter: ToonPresenter) => void;
}

export function ToonAvatar({
  look,
  emotion = 'FRIENDLY',
  gesture = null,
  action = null,
  speaking = false,
  word = null,
  className,
  label,
  framing = 'stage',
  facing = 0,
  fallback = null,
  onFallbackShown,
  onReady,
}: ToonAvatarProps): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const [presenter, setPresenter] = useState<ToonPresenter | null>(null);
  const [failed, setFailed] = useState(false);
  const ready = useRef(onReady);
  ready.current = onReady;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let p: ToonPresenter;
    try {
      const reducedMotion =
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      p = new ToonPresenter(el, look, { reducedMotion });
    } catch {
      setFailed(true);
      return;
    }
    setFailed(false);
    const ro = new ResizeObserver(([entry]) => {
      if (entry) p.resize(entry.contentRect.width, entry.contentRect.height);
    });
    ro.observe(el);
    setPresenter(p);
    ready.current?.(p);
    return () => {
      ro.disconnect();
      p.dispose();
      setPresenter(null);
    };
  }, [look]);

  useEffect(() => presenter?.setFraming(framing), [presenter, framing]);
  useEffect(() => presenter?.setRestYaw(facing), [presenter, facing]);
  useEffect(() => presenter?.setEmotion(emotion), [presenter, emotion]);
  useEffect(() => presenter?.setTalking(speaking), [presenter, speaking]);

  const mouthed = useRef<number | null>(null);
  useEffect(() => {
    if (!presenter || !word || !speaking || mouthed.current === word.nonce) return;
    mouthed.current = word.nonce;
    presenter.speakWord(word.text, word.ms);
  }, [presenter, word, speaking]);

  const lastGestureAt = useRef(-Infinity);
  useCue(gesture, (g) => {
    if (!presenter || g.name === 'NONE') return;
    const now = performance.now();
    if (now - lastGestureAt.current < GESTURE_GAP_MS) return;
    if (presenter.play(g.name)) lastGestureAt.current = now;
  });

  useCue(action, (a) => {
    if (!presenter) return;
    for (const name of a.names) presenter.play(name);
  });

  const fallbackShown = useRef(onFallbackShown);
  fallbackShown.current = onFallbackShown;
  useEffect(() => fallbackShown.current?.(failed), [failed]);

  return (
    <div className={className} role="img" aria-label={label}>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <div
          ref={host}
          style={{ position: 'absolute', inset: 0, visibility: failed ? 'hidden' : 'visible' }}
        />
        {failed && fallback ? (
          <div style={{ position: 'absolute', inset: 0 }}>{fallback}</div>
        ) : null}
      </div>
    </div>
  );
}
