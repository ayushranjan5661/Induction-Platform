/**
 * The built-in presenter, always in 3D: the 3D cartoon (`src/toon3d`), or a realistic model
 * (`src/character3d`) when its files exist. Thumbnails and card grids show a still 3D picture
 * (`ToonStill`). The 2D drawing (`src/character`) is kept only as the fallback for devices
 * without WebGL.
 *
 * This component adapts the app's presenter props (emotion, gesture cue, speaking, current
 * word, optional action cue) to whichever presenter is shown.
 */
import type { AvatarDto, Emotion, Gesture } from '@induction/shared';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { EMOTION_TO_EXPRESSION } from '../character/anim/clips/expressions';
import { GESTURE_TO_CLIP } from '../character/anim/clips/gestures';
import { CharacterController, type ClipName } from '../character/controller';
import { Character } from '../character/render/Character';
import { SpriteCharacter } from '../character/sprites/SpriteCharacter';
import { useCharacter } from '../character/useCharacter';
import { figureOf } from '../toon3d/figure.logic';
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
/** Still 3D pictures for thumbnails, rendered once and cached. */
const ToonStill = lazy(() => import('../toon3d/ToonStill').then((m) => ({ default: m.ToonStill })));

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
  /** `voice` is optional: without a set figure, the body follows the voice's gender. */
  avatar: Pick<AvatarDto, 'appearance' | 'energy' | 'themeColor' | 'name'> & {
    voice?: Pick<AvatarDto['voice'], 'gender'>;
  };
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
  className?: string;
  /** Live 3D cartoon only: camera framing (full body by default) and resting turn in radians. */
  framing?: 'stage' | 'medium';
  facing?: number;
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
  className,
  framing = 'stage',
  facing = 0,
}: AvatarProps): ReactElement {
  // Every presenter is 3D. Thumbnails are still 3D pictures (one live WebGL context per
  // thumbnail would be too many); a realistic model is used only live on the stage.
  const picture = still || portrait;
  const realistic = !picture ? avatar.appearance.realistic : undefined;
  const voiceGender = avatar.voice?.gender;
  const appearanceKey = `${JSON.stringify(avatar.appearance)}|${voiceGender ?? ''}`;
  // A presenter with no figure set looks like its voice: male voice, male body; female voice,
  // female body.
  const appearance = useMemo(
    () => ({ ...avatar.appearance, figure: figureOf(avatar.appearance.figure, voiceGender) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt only when the look changes
    [appearanceKey],
  );
  const look = useMemo(() => lookFor(appearance), [appearance]);
  // The 2D drawing appears only when the 3D presenter cannot run (no WebGL).
  const [toonFailed, setToonFailed] = useState(false);
  const drawingShown = toonFailed;
  const { controller, pose } = useCharacter({
    energy: avatar.energy,
    still: still || !drawingShown,
  });
  const frozen = useMemo(
    () => (still && drawingShown ? stillPose(emotion) : null),
    [still, drawingShown, emotion],
  );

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
      appearance={appearance}
      pose={frozen ?? pose}
      portrait={portrait}
      className={className}
      label={`${avatar.name}, presenter`}
    />
  );

  const label = `${avatar.name}, presenter`;
  // A still 3D picture for thumbnails and card grids.
  if (picture) {
    return (
      <Suspense fallback={<div className={className} />}>
        <ToonStill
          look={look}
          emotion={emotion}
          portrait={portrait}
          className={className}
          label={label}
          fallback={drawing}
          onFallbackShown={setToonFailed}
        />
      </Suspense>
    );
  }

  // The live 3D cartoon presenter. Falls back to the 2D drawing only without WebGL.
  const cartoon = (
    <Suspense fallback={<div className={className} />}>
      <ToonAvatar
        look={look}
        emotion={emotion}
        gesture={gesture}
        action={action}
        speaking={speaking}
        word={word}
        className={className}
        label={`${avatar.name}, presenter`}
        framing={framing}
        facing={facing}
        fallback={drawing}
        onFallbackShown={setToonFailed}
      />
    </Suspense>
  );

  // A realistic 3D presenter on the stage. Loads on demand and shows the 3D cartoon until ready
  // or if the model files are missing.
  if (realistic) {
    return (
      <Suspense fallback={cartoon}>
        <HumanAvatar
          body={realistic}
          emotion={emotion}
          gesture={gesture}
          action={action}
          speaking={speaking}
          word={word}
          className={className}
          label={`${avatar.name}, presenter`}
          fallback={cartoon}
        />
      </Suspense>
    );
  }
  return cartoon;
}
