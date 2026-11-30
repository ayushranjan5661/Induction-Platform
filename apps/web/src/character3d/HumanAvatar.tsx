/**
 * React wrapper for a realistic 3D presenter. Takes the same cues as the 2D
 * `Avatar` (emotion, gesture, action, speaking, word), so the player and the
 * scripts need no changes. If the model cannot be loaded it renders `fallback`
 * (the 2D character) instead.
 */
import type { Emotion } from '@induction/shared';
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { ActionCue, GestureCue, WordCue } from '../avatar/Avatar';
import { useCue } from '../avatar/useCue';
import type { AnimName, Body3D, Framing } from './config';
import { AvatarScene, ModelMissingError } from './AvatarScene';
import { isModelMissing, type LoadReport } from './assets';

/** 2D clip names cued by the player, mapped to the 3D avatar. */
const ACTION_TO_ANIM: Record<string, AnimName | 'walkIn' | 'walkOut' | 'sit' | 'stand'> = {
  walkIn: 'walkIn',
  walkOut: 'walkOut',
  sit: 'sit',
  stand: 'stand',
  wave: 'wave',
  greet: 'greet',
  cheer: 'cheer',
  jump: 'cheer',
  laugh: 'laugh',
  listen: 'listen',
  scratchHead: 'scratchHead',
  nod: 'nod',
  thumbsUp: 'thumbsUp',
  applaud: 'clap',
  think: 'think',
};

export interface HumanAvatarProps {
  body: Body3D;
  emotion?: Emotion;
  gesture?: GestureCue | null;
  action?: ActionCue | null;
  speaking?: boolean;
  word?: WordCue | null;
  framing?: Framing;
  /** Camera follows the avatar (dev lab). */
  followCamera?: boolean;
  background?: string;
  className?: string;
  label?: string;
  /** Shown while loading and when the model is missing. */
  fallback?: ReactNode;
  /** Told whether `fallback` is on screen, so its owner can pause it while hidden. */
  onFallbackShown?: (shown: boolean) => void;
  onReady?: (scene: AvatarScene, report: LoadReport) => void;
  onError?: (error: unknown) => void;
}

export function HumanAvatar({
  body,
  emotion = 'FRIENDLY',
  gesture = null,
  action = null,
  speaking = false,
  word = null,
  framing = 'medium',
  followCamera = false,
  background,
  className,
  label,
  fallback = null,
  onFallbackShown,
  onReady,
  onError,
}: HumanAvatarProps): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<AvatarScene | null>(null);
  const [failed, setFailed] = useState(false);
  const callbacks = useRef({ onReady, onError });
  callbacks.current = { onReady, onError };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    // Known to be missing: skip the WebGL setup and the 404, show the 2D character.
    if (isModelMissing(body)) {
      setFailed(true);
      return;
    }
    let s: AvatarScene;
    try {
      s = new AvatarScene(el, { body, framing, follow: followCamera, background });
    } catch (e) {
      // No WebGL: fall back to the 2D character.
      setFailed(true);
      callbacks.current.onError?.(e);
      return;
    }
    const ro = new ResizeObserver(([entry]) => {
      if (entry) s.resize(entry.contentRect.width, entry.contentRect.height);
    });
    ro.observe(el);
    let live = true;
    setFailed(false);
    s.load().then(
      (report) => {
        if (!live) return;
        setScene(s);
        callbacks.current.onReady?.(s, report);
      },
      (e: unknown) => {
        if (!live) return;
        setFailed(true);
        s.dispose(); // free the WebGL context; the 2D fallback is shown instead
        if (e instanceof ModelMissingError || (e as Error)?.message !== 'disposed')
          callbacks.current.onError?.(e);
      },
    );
    return () => {
      live = false;
      ro.disconnect();
      s.dispose();
      setScene(null);
    };
  }, [body, framing, followCamera, background]);

  const c = scene?.controller ?? null;
  useEffect(() => c?.setEmotion(emotion), [c, emotion]);
  useEffect(() => c?.setTalking(speaking), [c, speaking]);

  const mouthed = useRef<number | null>(null);
  useEffect(() => {
    if (!c || !word || !speaking || mouthed.current === word.nonce) return;
    mouthed.current = word.nonce;
    c.speakWord(word.text, word.ms);
  }, [c, word, speaking]);

  // Cues that arrive while the model loads are used up: the 2D drawing shown meanwhile has
  // played them, and replaying one once loaded (a walk-in mid-speech) would be out of place.
  useCue(gesture, (gesture) => c?.gesture(gesture.name));

  useCue(action, (action) => {
    if (!c) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    for (const name of action.names) {
      const mapped = ACTION_TO_ANIM[name];
      if (!mapped) continue;
      if (mapped === 'walkIn') {
        if (reduced) continue;
        // Enter from the side and stop facing the camera.
        c.teleport({ x: -2.2, z: 0 }, Math.PI / 2);
        c.goTo({ x: 0, z: 0 }, 0);
      } else if (mapped === 'walkOut') {
        if (!reduced) c.goTo({ x: 2.6, z: 0 });
      } else if (mapped === 'sit') c.sit();
      else if (mapped === 'stand') c.stand();
      else if (mapped === 'greet') c.greet();
      else c.play(mapped);
    }
  });

  const showFallback = failed || !scene;
  const fallbackShown = useRef(onFallbackShown);
  fallbackShown.current = onFallbackShown;
  useEffect(() => fallbackShown.current?.(showFallback), [showFallback]);

  return (
    <div className={className} role="img" aria-label={label}>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <div
          ref={host}
          style={{ position: 'absolute', inset: 0, visibility: failed ? 'hidden' : 'visible' }}
        />
        {showFallback && fallback ? (
          <div style={{ position: 'absolute', inset: 0 }}>{fallback}</div>
        ) : null}
      </div>
    </div>
  );
}
