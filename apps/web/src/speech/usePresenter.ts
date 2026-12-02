/** Drives an avatar through a list of script segments: voice, face, gestures and captions. */
import type { AvatarDto, Clip, Emotion, Gesture, SegmentAction } from '@induction/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActionCue, GestureCue, WordCue } from '../avatar/Avatar';
import type { ClipName } from '../character/controller';
import { ACTION_TO_CLIPS } from './conversation';
import { narrator } from './narrator';

export interface Caption {
  text: string;
  /** Current sentence within `text`. */
  from: number;
  to: number;
  /** Current word within `text` (equal when unknown). */
  wordFrom: number;
  wordTo: number;
}

export interface PresenterView {
  emotion: Emotion;
  gesture: GestureCue | null;
  /** Body actions and extra gestures by clip name (walk in, jump, listen…). */
  action: ActionCue | null;
  /** True from the first line to the last of a `present` call (pauses between lines included). */
  speaking: boolean;
  /** True only while the voice is actually making sound: drive the mouth with this. */
  voiced: boolean;
  mouthCue: number;
  /** The word being spoken now, for lip-sync. */
  word: WordCue | null;
  caption: Caption | null;
}

/** A spoken line, optionally with a whole-body action tag (blueprint SP2). */
export type PresentedClip = Clip & { action?: SegmentAction };

export interface Presenter {
  view: PresenterView;
  /** Speaks the segments in order. Resolves true if it reached the end. */
  present: (segments: readonly PresentedClip[], avatar: AvatarDto) => Promise<boolean>;
  /** Plays a gesture without speaking. */
  gesture: (name: Gesture) => void;
  /** Plays character clips by name, such as `walkIn`, or `jump` with `cheer`. */
  act: (...names: ClipName[]) => void;
  setEmotion: (emotion: Emotion) => void;
  /**
   * Forgets the last gesture and action cues. Call it with a presenter swap: a presenter plays
   * the cue it finds when it appears, which must be one meant for it, not the one before.
   */
  clearCues: () => void;
  stop: () => void;
}

export function usePresenter(initialEmotion: Emotion = 'FRIENDLY'): Presenter {
  const [view, setView] = useState<PresenterView>({
    emotion: initialEmotion,
    gesture: null,
    action: null,
    speaking: false,
    voiced: false,
    mouthCue: 0,
    word: null,
    caption: null,
  });
  const run = useRef(0);
  const nonce = useRef(0);

  const stop = useCallback(() => {
    run.current += 1;
    narrator.cancel();
    setView((v) => ({ ...v, speaking: false, voiced: false, word: null, caption: null }));
  }, []);

  const gesture = useCallback((name: Gesture) => {
    if (name === 'NONE') return;
    nonce.current += 1;
    setView((v) => ({ ...v, gesture: { name, nonce: nonce.current } }));
  }, []);

  const act = useCallback((...names: ClipName[]) => {
    nonce.current += 1;
    setView((v) => ({ ...v, action: { names, nonce: nonce.current } }));
  }, []);

  const setEmotion = useCallback((emotion: Emotion) => setView((v) => ({ ...v, emotion })), []);

  const clearCues = useCallback(
    () => setView((v) => (v.gesture || v.action ? { ...v, gesture: null, action: null } : v)),
    [],
  );

  const present = useCallback(
    async (segments: readonly PresentedClip[], avatar: AvatarDto): Promise<boolean> => {
      run.current += 1;
      const id = run.current;
      for (const segment of segments) {
        if (run.current !== id) return false;
        nonce.current += 1;
        const cue =
          segment.gesture === 'NONE' ? null : { name: segment.gesture, nonce: nonce.current };
        const actionCue =
          segment.action && segment.action !== 'NONE'
            ? { names: ACTION_TO_CLIPS[segment.action], nonce: (nonce.current += 1) }
            : null;
        setView((v) => ({
          ...v,
          emotion: segment.emotion,
          gesture: cue ?? v.gesture,
          action: actionCue ?? v.action,
          speaking: true,
          caption: { text: segment.text, from: 0, to: segment.text.length, wordFrom: 0, wordTo: 0 },
        }));
        const finished = await narrator.speak(segment.text, avatar.voice, segment.emotion, {
          onSentence: (from, to) => {
            if (run.current !== id) return;
            setView((v) =>
              v.caption
                ? { ...v, caption: { ...v.caption, from, to, wordFrom: from, wordTo: from } }
                : v,
            );
          },
          onVoice: (on) => {
            if (run.current !== id) return;
            setView((v) => ({ ...v, voiced: on, word: on ? v.word : null }));
          },
          onWord: (wordFrom, wordTo, ms) => {
            if (run.current !== id) return;
            const text = segment.text.slice(wordFrom, wordTo);
            setView((v) => ({
              ...v,
              mouthCue: v.mouthCue + 1,
              word: { text, nonce: v.mouthCue + 1, ms },
              caption: v.caption ? { ...v.caption, wordFrom, wordTo } : v.caption,
            }));
          },
        });
        if (!finished || run.current !== id) return false;
        setView((v) => ({ ...v, speaking: false, voiced: false, word: null }));
        if (!(await narrator.wait(280)) || run.current !== id) return false;
      }
      if (run.current !== id) return false;
      setView((v) => ({
        ...v,
        speaking: false,
        voiced: false,
        word: null,
        emotion: avatar.defaultEmotion,
      }));
      return true;
    },
    [],
  );

  useEffect(() => () => narrator.cancel(), []);

  return useMemo(
    () => ({ view, present, gesture, act, setEmotion, clearCues, stop }),
    [view, present, gesture, act, setEmotion, clearCues, stop],
  );
}
