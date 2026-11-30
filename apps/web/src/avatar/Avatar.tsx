/**
 * The built-in presenter: a 2D cartoon character in SVG, animated in the browser
 * (see `src/character`). No video, no external service. It is either one of the
 * ready-drawn characters (`appearance.character`, see `character/sprites`) or one
 * built from the appearance fields; both are driven by the same controller.
 *
 * This component adapts the app's presenter props (emotion, gesture cue,
 * speaking, current word, optional action cue) to the character controller,
 * which does the animation; `Character` draws each pose.
 */
import type { AvatarDto, Emotion, Gesture } from '@induction/shared';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { EMOTION_TO_EXPRESSION } from '../character/anim/clips/expressions';
import { GESTURE_TO_CLIP } from '../character/anim/clips/gestures';
import { CharacterController, type ClipName } from '../character/controller';
import { Character } from '../character/render/Character';
import { SpriteCharacter } from '../character/sprites/SpriteCharacter';
import { useCharacter } from '../character/useCharacter';
import { lookFor } from '../toon3d/looks';
import { useCue } from './useCue';

/** The realistic 3D presenter (Three.js) is downloaded only when one is shown. */
const HumanAvatar = lazy(() =>
  import('../character3d/HumanAvatar').then((m) => ({ default: m.HumanAvatar })),
);
/** The 3D cartoon presenter (Three.js, built in code) is downloaded only when one is shown. */
const ToonAvatar = lazy(() =>
  import('../toon3d/ToonAvatar').then((m) => ({ default: m.ToonAvatar })),
);

export interface GestureCue {
  name: Gesture;
  /** Change this to replay the same gesture. */
  nonce: number;
}

/** The word being spoken now. */
export interface WordCue {
  text: string;
  /** Changes on every word, even a repeated one. */
  nonce: number;
  /** How long the word should take, in milliseconds. */
  ms: number;
}

/** Body actions or extra gestures by clip name (walk in, jump, cheer, listen…), played together. */
export interface ActionCue {
  names: ClipName[];
  nonce: number;
}

interface AvatarProps {
  avatar: Pick<AvatarDto, 'appearance' | 'energy' | 'themeColor' | 'name'>;
  emotion?: Emotion;
  gesture?: GestureCue | null;
  /** Clips to play by name, such as `walkIn`, `jump` or `listen`. */
  action?: ActionCue | null;
  speaking?: boolean;
  /** Kept for compatibility; lip-sync now follows `word`. */
  mouthCue?: number;
  /** The current word, for lip-sync. Without it the mouth moves in a generic talking rhythm. */
  word?: WordCue | null;
  /** Draw a single frame with no animation (thumbnails, lists). */
  still?: boolean;
  /** Crop to the head and shoulders (small round thumbnails). */
  portrait?: boolean;
  /** Keep the 2D drawing even for a 3D presenter (grids of cards). */
  flat?: boolean;
  className?: string;
}

/** Minimum time between scripted gestures, so the hands are not always moving. */
const GESTURE_GAP_MS = 4000;

/** A settled pose for still pictures: the expression applied, no blink, no motion. */
function stillPose(emotion: Emotion) {
  const c = new CharacterController({ reducedMotion: true, random: () => 0.5 });
  c.setExpression(EMOTION_TO_EXPRESSION[emotion], 0);
  let pose = c.update(0);
  for (let i = 0; i < 24; i += 1) pose = c.update(50);
  return pose;
}

export function Avatar({
  avatar,
  emotion = 'FRIENDLY',
  gesture = null,
  action = null,
  speaking = false,
  word = null,
  still = false,
  portrait = false,
  flat = false,
  className,
}: AvatarProps): ReactElement {
  // While the 3D presenter is on screen the 2D drawing is hidden: pause its animation loop.
  // Thumbnails stay 2D (one WebGL context each would be too many).
  const realistic = !still && !portrait && !flat ? avatar.appearance.realistic : undefined;
  // The 3D cartoon is shown on its own, or in place of a realistic model whose files are missing.
  // On for every presenter unless an admin chose the 2D drawing (`toon3d: false`).
  const toon = !still && !portrait && !flat && avatar.appearance.toon3d !== false;
  const appearanceKey = JSON.stringify(avatar.appearance);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt only when the look changes
  const look = useMemo(() => (toon ? lookFor(avatar.appearance) : null), [toon, appearanceKey]);
  const [realisticFallback, setRealisticFallback] = useState(true);
  const [toonFailed, setToonFailed] = useState(false);
  const drawingShown = realistic
    ? realisticFallback && (!look || toonFailed)
    : look
      ? toonFailed
      : true;
  const { controller, pose } = useCharacter({
    energy: avatar.energy,
    still: still || !drawingShown,
  });
  const frozen = useMemo(() => (still ? stillPose(emotion) : null), [still, emotion]);

  useEffect(() => {
    controller.setExpression(EMOTION_TO_EXPRESSION[emotion]);
  }, [controller, emotion]);

  const lastGestureAt = useRef(-Infinity);
  useCue(gesture, (gesture) => {
    if (gesture.name === 'NONE') return;
    // Rest the hands between gestures: skip one cued too soon after the last.
    const now = performance.now();
    if (now - lastGestureAt.current < GESTURE_GAP_MS) return;
    if (controller.play(GESTURE_TO_CLIP[gesture.name], { force: true }))
      lastGestureAt.current = now;
  });

  // Like a gesture, an action already cued when the presenter appears plays then: the player
  // clears the cues on every presenter swap (`clearCues`), so it is one meant for this presenter
  // (for example cued during the stage's exit animation).
  useCue(action, (action) => {
    for (const name of action.names) controller.play(name, { force: true });
  });

  useEffect(() => {
    controller.setSpeaking(speaking);
  }, [controller, speaking]);

  // Each word is mouthed once. Resuming after a pause flips `speaking` back on but must not
  // replay the last word with no sound.
  const mouthed = useRef<number | null>(null);
  useEffect(() => {
    if (!word || !speaking || mouthed.current === word.nonce) return;
    mouthed.current = word.nonce;
    controller.speakWord(word.text, word.ms);
  }, [controller, word, speaking]);

  // A ready-drawn character, driven by the same controller and poses.
  const drawing = avatar.appearance.character ? (
    <SpriteCharacter
      character={avatar.appearance.character}
      pose={frozen ?? pose}
      portrait={portrait}
      className={className}
      label={`${avatar.name}, presenter`}
    />
  ) : (
    <Character
      appearance={avatar.appearance}
      pose={frozen ?? pose}
      portrait={portrait}
      className={className}
      label={`${avatar.name}, presenter`}
    />
  );

  // A 3D cartoon presenter. Shows the 2D drawing while its code loads or without WebGL.
  const cartoon = look ? (
    <Suspense fallback={drawing}>
      <ToonAvatar
        look={look}
        emotion={emotion}
        gesture={gesture}
        action={action}
        speaking={speaking}
        word={word}
        className={className}
        label={`${avatar.name}, presenter`}
        fallback={drawing}
        onFallbackShown={setToonFailed}
      />
    </Suspense>
  ) : null;

  // A realistic 3D presenter on the stage. Loads on demand and shows the 3D cartoon (if set) or the
  // 2D drawing until ready or if the model is missing.
  if (realistic) {
    return (
      <Suspense fallback={cartoon ?? drawing}>
        <HumanAvatar
          body={realistic}
          emotion={emotion}
          gesture={gesture}
          action={action}
          speaking={speaking}
          word={word}
          className={className}
          label={`${avatar.name}, presenter`}
          fallback={cartoon ?? drawing}
          onFallbackShown={setRealisticFallback}
        />
      </Suspense>
    );
  }
  if (cartoon) return cartoon;
  return drawing;
}
