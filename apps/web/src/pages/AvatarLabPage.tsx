/**
 * Development-only test bench for the realistic 3D avatar (`/dev/avatar3d`, staff app,
 * `npm run dev` only). Drives movement and animation with buttons or the keyboard and
 * shows the live state, blend weights and which clips were found or are missing.
 */
import { EMOTIONS, type Emotion } from '@induction/shared';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { estimateWordMs } from '../character/visemes';
import type { LoadReport } from '../character3d/assets';
import type { AvatarScene } from '../character3d/AvatarScene';
import type { AvatarSnapshot } from '../character3d/AvatarController';
import { ANIM_NAMES, type AnimName, type Body3D, type Framing } from '../character3d/config';
import { HumanAvatar } from '../character3d/HumanAvatar';

const SAMPLE =
  'Welcome to the team. Over the next few minutes we will walk through how we work, who you will meet, and the policies that keep everyone safe.';

const KEYS = [
  ['W / S', 'walk forward / back'],
  ['A / D', 'walk left / right (keeps facing)'],
  ['Shift', 'run (with W)'],
  ['Q / E', 'turn left / right'],
  ['X', 'turn around'],
  ['Space', 'stop'],
  ['T', 'talk on/off'],
  ['V', 'wave'],
  ['G', 'greet'],
  ['C', 'sit / stand'],
] as const;

type Held = { forward: number; right: number; turn: number; run: boolean };
const NONE: Held = { forward: 0, right: 0, turn: 0, run: false };

export function AvatarLabPage(): ReactElement {
  const [body, setBody] = useState<Body3D>('female');
  const [framing, setFraming] = useState<Framing>('full');
  const [follow, setFollow] = useState(true);
  const [emotion, setEmotion] = useState<Emotion>('FRIENDLY');
  const [talking, setTalking] = useState(false);
  const [report, setReport] = useState<LoadReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [snap, setSnap] = useState<AvatarSnapshot | null>(null);
  const [ik, setIk] = useState(true);
  const [inPlace, setInPlace] = useState(false);
  const [eyeContact, setEyeContact] = useState(true);
  const [preview, setPreview] = useState<AnimName>('wave');
  const scene = useRef<AvatarScene | null>(null);
  const held = useRef<Held>({ ...NONE });

  const c = () => scene.current?.controller ?? null;
  const drive = useCallback((next: Partial<Held>) => {
    held.current = { ...held.current, ...next };
    c()?.setInput(held.current);
  }, []);
  const stop = useCallback(() => {
    held.current = { ...NONE };
    c()?.stop();
  }, []);

  // Live state readout, a few times a second.
  useEffect(() => {
    const id = window.setInterval(() => {
      const ctl = c();
      if (ctl) setSnap(ctl.snapshot());
    }, 120);
    return () => window.clearInterval(id);
  }, []);

  // Simulated speech: one word at a time, so lip-sync and talking can be tested without audio.
  useEffect(() => {
    const ctl = c();
    ctl?.setTalking(talking);
    if (!talking) return;
    const words = SAMPLE.split(' ');
    let i = 0;
    let timer = 0;
    const next = () => {
      const w = words[i % words.length]!;
      i += 1;
      const ms = estimateWordMs(w);
      c()?.speakWord(w, ms);
      timer = window.setTimeout(next, ms + (/[.,]$/.test(w) ? 260 : 40));
    };
    next();
    return () => window.clearTimeout(timer);
  }, [talking, report]);

  useEffect(() => {
    const ctl = c();
    if (ctl) ctl.ikEnabled = ik;
  }, [ik, report]);
  useEffect(() => {
    const ctl = c();
    if (ctl) ctl.inPlace = inPlace;
  }, [inPlace, report]);
  useEffect(() => {
    if (scene.current) scene.current.lookAtCamera = eyeContact;
  }, [eyeContact, report]);

  const toggleSit = useCallback(() => {
    const ctl = c();
    if (!ctl) return;
    if (ctl.posture === 'standing') {
      ctl.sit();
      scene.current?.showChair(true);
    } else {
      ctl.stand();
      window.setTimeout(() => scene.current?.showChair(false), 1600);
    }
  }, []);

  // Keyboard.
  useEffect(() => {
    const isField = (t: EventTarget | null) =>
      t instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);
    const pressed = new Set<string>();
    const sync = () =>
      drive({
        forward: (pressed.has('w') ? 1 : 0) - (pressed.has('s') ? 1 : 0),
        right: (pressed.has('d') ? 1 : 0) - (pressed.has('a') ? 1 : 0),
        turn: (pressed.has('q') ? 1 : 0) - (pressed.has('e') ? 1 : 0),
        run: pressed.has('shift'),
      });
    const down = (e: KeyboardEvent) => {
      if (isField(e.target) || e.repeat) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'shift'].includes(k)) {
        pressed.add(k);
        sync();
        e.preventDefault();
      } else if (k === ' ') {
        pressed.clear();
        stop();
        e.preventDefault();
      } else if (k === 'x') c()?.turnAround();
      else if (k === 't') setTalking((v) => !v);
      else if (k === 'v') c()?.play('wave');
      else if (k === 'g') c()?.greet();
      else if (k === 'c') toggleSit();
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (pressed.delete(k)) sync();
    };
    const blur = () => {
      pressed.clear();
      sync();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [drive, stop, toggleSit]);

  const btn =
    'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 active:bg-slate-200';
  const ctl = scene.current?.controller ?? null;

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 lg:flex-row">
      <div className="relative h-[60vh] flex-1 lg:h-screen">
        <HumanAvatar
          key={`${body}-${framing}-${follow}`}
          body={body}
          framing={framing}
          followCamera={follow}
          emotion={emotion}
          background="#e8ecf2"
          className="absolute inset-0"
          label="Realistic avatar test"
          onReady={(s, r) => {
            scene.current = s;
            // Handle for automated browser checks (this page exists only in development).
            (window as unknown as { __avatarLab?: AvatarScene }).__avatarLab = s;
            held.current = { ...NONE };
            setReport(r);
            setError(null);
          }}
          onError={(e) => {
            scene.current = null;
            setReport(null);
            setError(e instanceof Error ? e.message : String(e));
          }}
          fallback={
            error ? (
              <div className="flex h-full items-center justify-center p-6">
                <div className="max-w-lg rounded-xl bg-white p-5 text-sm text-slate-700 shadow">
                  <p className="font-semibold text-slate-900">No character model loaded</p>
                  <p className="mt-2">{error}</p>
                  <p className="mt-2">
                    Put rigged GLB files and animation clips in{' '}
                    <code>apps/web/public/avatars3d/</code> and list them in{' '}
                    <code>manifest.json</code> (see the README in that folder), then reload.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                Loading…
              </div>
            )
          }
        />
        {snap ? (
          <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-black/65 px-3 py-2 font-mono text-xs text-white">
            <div className="text-sm font-semibold">{snap.state}</div>
            <div>
              speed {snap.speed.toFixed(2)} m/s · fwd {snap.localForward.toFixed(2)} · right{' '}
              {snap.localRight.toFixed(2)}
            </div>
            <div>
              facing {((snap.yaw * 180) / Math.PI).toFixed(0)}° · turning{' '}
              {((snap.yawRate * 180) / Math.PI).toFixed(0)}°/s
            </div>
            <div>
              lip-sync {snap.lipSync} · IK {snap.ik ? 'on' : 'off'} · phase{' '}
              {snap.anim.phase.toFixed(2)}
            </div>
            {snap.anim.base.map((b) => (
              <div key={b.name}>
                base {b.name} {(b.weight * 100).toFixed(0)}%
              </div>
            ))}
            {snap.anim.overlay.map((b) => (
              <div key={b.name}>
                upper {b.name} {(b.weight * 100).toFixed(0)}%
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <aside className="w-full space-y-4 overflow-y-auto p-4 lg:h-screen lg:w-96">
        <h1 className="text-lg font-semibold text-slate-900">Avatar lab (dev only)</h1>

        <div className="grid grid-cols-2 gap-2 text-sm">
          <label className="flex flex-col gap-1">
            Model
            <select
              className="rounded border px-2 py-1"
              value={body}
              onChange={(e) => setBody(e.target.value as Body3D)}
            >
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Camera
            <select
              className="rounded border px-2 py-1"
              value={framing}
              onChange={(e) => setFraming(e.target.value as Framing)}
            >
              <option value="full">Full body</option>
              <option value="medium">Medium</option>
              <option value="closeup">Close-up</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Emotion
            <select
              className="rounded border px-2 py-1"
              value={emotion}
              onChange={(e) => setEmotion(e.target.value as Emotion)}
            >
              {EMOTIONS.map((e) => (
                <option key={e}>{e}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-col justify-end gap-1">
            <label>
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => setFollow(e.target.checked)}
              />{' '}
              Follow camera
            </label>
            <label>
              <input type="checkbox" checked={ik} onChange={(e) => setIk(e.target.checked)} /> Foot
              IK
            </label>
            <label>
              <input
                type="checkbox"
                checked={inPlace}
                onChange={(e) => setInPlace(e.target.checked)}
              />{' '}
              Treadmill (in place)
            </label>
            <label>
              <input
                type="checkbox"
                checked={eyeContact}
                onChange={(e) => setEyeContact(e.target.checked)}
              />{' '}
              Eye contact
            </label>
          </div>
        </div>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-700">Movement</h2>
          <div className="flex flex-wrap gap-2">
            <button
              className={btn}
              onClick={() => {
                stop();
                ctl?.anim.setIdle('idle');
              }}
            >
              Idle
            </button>
            <button
              className={btn}
              onClick={() => {
                stop();
                ctl?.anim.setIdle('breathe');
              }}
            >
              Breathing idle
            </button>
            <button className={btn} onClick={() => drive({ ...NONE, forward: 1 })}>
              Walk forward
            </button>
            <button className={btn} onClick={() => drive({ ...NONE, forward: -1 })}>
              Walk backward
            </button>
            <button className={btn} onClick={() => drive({ ...NONE, right: -1 })}>
              Walk left
            </button>
            <button className={btn} onClick={() => drive({ ...NONE, right: 1 })}>
              Walk right
            </button>
            <button className={btn} onClick={() => drive({ ...NONE, forward: 1, run: true })}>
              Run
            </button>
            <button className={btn} onClick={() => drive({ ...NONE, turn: 1 })}>
              Turn left
            </button>
            <button className={btn} onClick={() => drive({ ...NONE, turn: -1 })}>
              Turn right
            </button>
            <button className={btn} onClick={() => ctl?.turnAround()}>
              Turn around
            </button>
            <button className={btn} onClick={() => drive({ ...NONE, forward: 1, turn: 0.6 })}>
              Walk and turn
            </button>
            <button
              className={btn}
              onClick={() => {
                stop();
                ctl?.goTo({ x: 0, z: 0 }, 0);
              }}
            >
              Walk home
            </button>
            <button className={`${btn} border-rose-300 text-rose-700`} onClick={stop}>
              Stop
            </button>
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-700">Actions</h2>
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={() => setTalking((v) => !v)}>
              {talking ? 'Stop talking' : 'Talk'}
            </button>
            <button className={btn} onClick={() => ctl?.play('wave')}>
              Wave
            </button>
            <button className={btn} onClick={() => ctl?.greet()}>
              Greet
            </button>
            <button className={btn} onClick={toggleSit}>
              {ctl?.posture === 'standing' || !ctl ? 'Sit' : 'Stand up'}
            </button>
          </div>
          <div className="mt-2 flex gap-2">
            <select
              className="flex-1 rounded border px-2 py-1 text-sm"
              value={preview}
              onChange={(e) => setPreview(e.target.value as AnimName)}
            >
              {ANIM_NAMES.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <button className={btn} onClick={() => ctl?.play(preview)}>
              Play on upper body
            </button>
          </div>
        </section>

        <section className="text-xs text-slate-600">
          <h2 className="mb-1 text-sm font-semibold text-slate-700">Keyboard</h2>
          {KEYS.map(([k, v]) => (
            <div key={k}>
              <span className="inline-block w-16 font-mono">{k}</span>
              {v}
            </div>
          ))}
        </section>

        {report ? (
          <section className="text-xs text-slate-700">
            <h2 className="mb-1 text-sm font-semibold text-slate-700">Assets</h2>
            <p className="break-all">Model: {report.modelUrl}</p>
            <p className="mt-1">
              Lip-sync: {ctl?.face.mode ?? '…'} · blink: {ctl?.face.canBlink ? 'yes' : 'no'} ·
              expression shapes: {ctl?.face.expressionShapes ?? 0}
            </p>
            <p className="mt-2 font-medium">Found ({report.found.length})</p>
            <ul>
              {report.found.map((f) => (
                <li key={f.name}>
                  {f.name} <span className="text-slate-400">← {f.source}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 font-medium">Missing ({report.missing.length})</p>
            <ul>
              {report.missing.map((m) => (
                <li key={m}>
                  {m}
                  <span className="text-slate-400">
                    {' '}
                    {ctl?.anim.fallbackOf(m)
                      ? `→ uses ${ctl.anim.fallbackOf(m)}`
                      : '→ nothing plays'}
                  </span>
                </li>
              ))}
            </ul>
            {report.warnings.length ? (
              <>
                <p className="mt-2 font-medium text-amber-700">Warnings</p>
                <ul className="text-amber-700">
                  {report.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>
        ) : null}
      </aside>
    </div>
  );
}
