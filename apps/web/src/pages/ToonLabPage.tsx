/**
 * Development-only test bench for the 3D cartoon presenter (`/dev/toon3d`, staff app,
 * `npm run dev` only): pick a character, walk in and out, play every gesture and
 * emotion, and talk a sample line with lip-sync. `?c=06-mateo` picks the character.
 */
import { CHARACTERS, EMOTIONS, GESTURES, type CharacterId, type Emotion } from '@induction/shared';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { GestureCue, WordCue } from '../avatar/Avatar';
import { estimateWordMs } from '../character/visemes';
import { CHARACTER_LOOKS } from '../toon3d/looks';
import { ToonAvatar } from '../toon3d/ToonAvatar';
import { ToonStill } from '../toon3d/ToonStill';
import type { ToonPresenter } from '../toon3d/ToonPresenter';

const SAMPLE =
  'Welcome to the team. Over the next few minutes we will walk through how we work, who you will meet, and the policies that keep everyone safe.';
const ACTIONS = [
  'walkIn',
  'walkOut',
  'greet',
  'cheer',
  'jump',
  'laugh',
  'listen',
  'scratchHead',
] as const;

declare global {
  interface Window {
    __toon?: ToonPresenter;
  }
}

export function ToonLabPage(): ReactElement {
  const initial = new URLSearchParams(window.location.search).get('c') as CharacterId | null;
  const [character, setCharacter] = useState<CharacterId>(
    initial && initial in CHARACTER_LOOKS ? initial : '06-mateo',
  );
  const [emotion, setEmotion] = useState<Emotion>('FRIENDLY');
  const [gesture, setGesture] = useState<GestureCue | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [word, setWord] = useState<WordCue | null>(null);
  const [snap, setSnap] = useState('');
  const presenter = useRef<ToonPresenter | null>(null);
  const nonce = useRef(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      const s = presenter.current?.snapshot();
      if (s)
        setSnap(
          `x ${s.x.toFixed(2)}  z ${s.z.toFixed(2)}  yaw ${s.yaw.toFixed(2)}  speed ${s.speed.toFixed(2)}  feet ${s.stance
            .map((d) => (d ? 'down' : 'up'))
            .join('/')}${s.walking ? '  walking' : ''}${s.offstage ? '  off stage' : ''}`,
        );
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  // Talks the sample line word by word, as the narrator would.
  useEffect(() => {
    if (!speaking) return;
    const words = SAMPLE.split(/\s+/);
    let i = 0;
    let timer = 0;
    const next = () => {
      if (i >= words.length) {
        setSpeaking(false);
        return;
      }
      const text = words[i]!;
      const ms = estimateWordMs(text);
      setWord({ text, ms, nonce: (nonce.current += 1) });
      i += 1;
      timer = window.setTimeout(next, ms + (/[.,]$/.test(text) ? 260 : 40));
    };
    next();
    return () => window.clearTimeout(timer);
  }, [speaking]);

  const bare = new URLSearchParams(window.location.search).has('bare');
  // ?bare&still: a grid of the still pictures used for thumbnails
  if (bare && new URLSearchParams(window.location.search).has('still'))
    return (
      <div className="grid h-screen w-screen grid-cols-5 gap-2 bg-slate-700 p-2">
        {CHARACTERS.slice(0, 10).map((c) => (
          <ToonStill
            key={c.id}
            look={CHARACTER_LOOKS[c.id]}
            portrait={CHARACTERS.indexOf(c) % 2 === 0}
            className="h-full w-full overflow-hidden rounded bg-slate-800"
          />
        ))}
      </div>
    );
  const labQuery = new URLSearchParams(window.location.search);
  if (bare)
    return (
      <div className="h-screen w-screen bg-gradient-to-b from-slate-600 to-slate-800">
        <ToonAvatar
          look={CHARACTER_LOOKS[character]}
          className="h-full w-full"
          // ?frame=medium&face=0.26: the player's medium shot, turned toward the content
          framing={labQuery.get('frame') === 'medium' ? 'medium' : 'stage'}
          facing={Number(labQuery.get('face') || 0)}
          onReady={(p) => {
            window.__toon = p;
            const q = new URLSearchParams(window.location.search);
            p.pause();
            const e = q.get('emotion');
            if (e) p.setEmotion(e as Emotion);
            for (const a of (q.get('act') ?? '').split(',').filter(Boolean)) p.play(a);
            const say = q.get('talk');
            if (say) {
              p.setTalking(true);
              p.speakWord(say, 100000);
            }
            for (let i = 0; i < Math.round(Number(q.get('t') || 0) * 60); i += 1) p.step(1 / 60);
            // ?frame=portrait: head and shoulders, as in thumbnails
            if (q.get('frame') === 'portrait') p.setFraming('portrait');
            p.step(1 / 60);
          }}
        />
      </div>
    );

  const btn = 'rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-sm hover:bg-white/10';
  return (
    <div className="flex min-h-screen flex-col bg-ink-950 text-slate-100 lg:flex-row">
      <div className="relative h-[70vh] flex-1 bg-gradient-to-b from-slate-700 to-slate-900 lg:h-screen">
        <ToonAvatar
          look={CHARACTER_LOOKS[character]}
          emotion={emotion}
          gesture={gesture}
          speaking={speaking}
          word={word}
          className="absolute inset-0"
          label="3D cartoon presenter"
          onReady={(p) => {
            presenter.current = p;
            window.__toon = p;
            // Frozen frames for screenshots: ?act=walkIn,WAVE&t=1.2&emotion=CHEERFUL&talk=aa
            const q = new URLSearchParams(window.location.search);
            const t = Number(q.get('t'));
            if (!q.get('act') && !t) return;
            p.pause();
            const e = q.get('emotion');
            if (e) p.setEmotion(e as Emotion);
            for (const a of (q.get('act') ?? '').split(',').filter(Boolean)) p.play(a);
            const say = q.get('talk');
            if (say) {
              p.setTalking(true);
              p.speakWord(say, 100000);
            }
            for (let i = 0; i < Math.round((t || 0) * 60); i += 1) p.step(1 / 60);
            p.step(1 / 60);
          }}
        />
        <p className="absolute bottom-2 left-3 font-mono text-xs text-slate-300">{snap}</p>
      </div>
      <aside className="w-full space-y-4 overflow-y-auto p-4 lg:h-screen lg:w-96">
        <h1 className="text-lg font-semibold">3D cartoon presenter lab</h1>
        <label className="block text-sm">
          Character
          <select
            className="mt-1 w-full rounded-md bg-ink-900 p-1.5"
            value={character}
            onChange={(e) => setCharacter(e.target.value as CharacterId)}
          >
            {CHARACTERS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.look})
              </option>
            ))}
          </select>
        </label>
        <section>
          <p className="mb-1 text-sm text-slate-400">Moves</p>
          <div className="flex flex-wrap gap-1.5">
            {ACTIONS.map((a) => (
              <button
                key={a}
                type="button"
                className={btn}
                onClick={() => presenter.current?.play(a)}
              >
                {a}
              </button>
            ))}
            <button type="button" className={btn} onClick={() => setSpeaking((s) => !s)}>
              {speaking ? 'Stop talking' : 'Talk'}
            </button>
          </div>
        </section>
        <section>
          <p className="mb-1 text-sm text-slate-400">Gestures</p>
          <div className="flex flex-wrap gap-1.5">
            {GESTURES.filter((g) => g !== 'NONE').map((g) => (
              <button
                key={g}
                type="button"
                className={btn}
                onClick={() => setGesture({ name: g, nonce: (nonce.current += 1) })}
              >
                {g}
              </button>
            ))}
          </div>
        </section>
        <section>
          <p className="mb-1 text-sm text-slate-400">Emotion</p>
          <div className="flex flex-wrap gap-1.5">
            {EMOTIONS.map((e) => (
              <button
                key={e}
                type="button"
                className={`${btn} ${e === emotion ? 'bg-white/20' : ''}`}
                onClick={() => setEmotion(e)}
              >
                {e}
              </button>
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
}
