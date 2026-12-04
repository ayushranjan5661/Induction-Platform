/**
 * Still pictures of the 3D cartoon presenter for thumbnails and card grids. A page can show
 * 20 or more thumbnails, and a browser allows only a handful of live WebGL contexts, so each
 * picture is rendered once by a short-lived presenter (one at a time), kept as an image and
 * cached for the rest of the session.
 */
import type { Emotion } from '@induction/shared';
import type { ToonLook } from './looks';
import { ToonPresenter } from './ToonPresenter';

export interface SnapshotOptions {
  emotion: Emotion;
  portrait: boolean;
  width: number;
  height: number;
}

const cache = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();

/**
 * Waits for a fresh task. Chained promise callbacks run back to back as microtasks, so without
 * this a grid of 20 thumbnails is built in one long block and the page cannot paint or respond
 * until the last one is done. Yielding between pictures lets each appear as it is ready.
 */
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A PNG data URL of the presenter standing in the given expression, or null without WebGL. */
export function toonSnapshot(look: ToonLook, o: SnapshotOptions): Promise<string | null> {
  const key = JSON.stringify([look, o.emotion, o.portrait, o.width, o.height]);
  let hit = cache.get(key);
  if (!hit) {
    hit = queue.then(nextTask).then(() => render(look, o));
    queue = hit.catch(() => null);
    cache.set(key, hit);
  }
  return hit;
}

function render(look: ToonLook, o: SnapshotOptions): string | null {
  const host = document.createElement('div');
  let p: ToonPresenter | null = null;
  try {
    p = new ToonPresenter(host, look, { reducedMotion: true, random: () => 0.5 });
    p.pause();
    p.setEmotion(o.emotion);
    p.resize(o.width, o.height);
    // let the face settle on the expression (before the first blink at 1.5 s)
    for (let i = 0; i < 30; i += 1) p.step(0.04);
    if (o.portrait) p.setFraming('portrait');
    p.step(0.001);
    return p.renderer.domElement.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    p?.dispose();
  }
}
