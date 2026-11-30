/**
 * High-level body state: standing, sitting down, seated, standing up, and
 * full-body one-shot moves (greeting, turning around). Pure and tested; the
 * animation controller asks it what may play and tells it when clips end.
 */
import type { AnimName } from './config';

export type Posture = 'standing' | 'sittingDown' | 'seated' | 'standingUp';

export interface BodyState {
  posture: Posture;
  /** A full-body move that holds the legs (greet, turn around). */
  oneShot: AnimName | null;
}

export type BodyEvent =
  | { type: 'sit' }
  | { type: 'stand' }
  | { type: 'oneShot'; name: AnimName }
  | { type: 'finished'; name: AnimName }
  | { type: 'cancel' };

export const INITIAL_BODY: BodyState = { posture: 'standing', oneShot: null };

export interface Available {
  has: (name: AnimName) => boolean;
}

export function bodyReducer(state: BodyState, event: BodyEvent, clips: Available): BodyState {
  switch (event.type) {
    case 'sit':
      if (state.posture !== 'standing') return state;
      // Without a sit-down clip, go straight to seated (or stay standing without a seated pose).
      if (clips.has('sitDown')) return { posture: 'sittingDown', oneShot: null };
      return clips.has('sitIdle') ? { posture: 'seated', oneShot: null } : state;
    case 'stand':
      if (state.posture === 'seated' || state.posture === 'sittingDown')
        return clips.has('standUp')
          ? { posture: 'standingUp', oneShot: null }
          : { posture: 'standing', oneShot: null };
      return state;
    case 'oneShot':
      if (state.posture !== 'standing' || !clips.has(event.name)) return state;
      return { ...state, oneShot: event.name };
    case 'finished':
      if (state.posture === 'sittingDown' && event.name === 'sitDown')
        return { posture: 'seated', oneShot: null };
      if (state.posture === 'standingUp' && event.name === 'standUp')
        return { posture: 'standing', oneShot: null };
      if (state.oneShot === event.name) return { ...state, oneShot: null };
      return state;
    case 'cancel':
      return state.oneShot ? { ...state, oneShot: null } : state;
  }
}

/** Whether the legs are free for walking and turning. */
export function canMove(state: BodyState): boolean {
  return state.posture === 'standing' && state.oneShot === null;
}

/** The single full-body clip that owns the base layer now, if any. */
export function baseClip(state: BodyState): AnimName | null {
  switch (state.posture) {
    case 'sittingDown':
      return 'sitDown';
    case 'seated':
      return 'sitIdle';
    case 'standingUp':
      return 'standUp';
    default:
      return state.oneShot;
  }
}

/** Readable name of what the body is doing, for the dev lab. */
export function describe(state: BodyState, locomotion: string): string {
  if (state.posture !== 'standing') return state.posture;
  return state.oneShot ?? locomotion;
}
