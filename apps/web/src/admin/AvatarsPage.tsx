/** Presenters: look, voice, personality, and a live preview of every emotion and gesture. */
import { askConfirm } from '../components/dialogs';
import {
  CHARACTERS,
  EMOTIONS,
  GESTURES,
  BOTTOMS,
  BUILDS,
  LOOK_HAIR_STYLES,
  LOOK_TOPS,
  type AvatarAppearance,
  type AvatarDto,
  type AvatarLook,
  type AvatarUpsertInput,
  type CharacterId,
  type Emotion,
  type Gesture,
} from '@induction/shared';
import { useState, type ReactElement } from 'react';
import { Avatar } from '../avatar/Avatar';
import {
  Button,
  Card,
  ErrorNote,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  Textarea,
  pretty,
} from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { ACCENTED, HOODED, LAYERED, TIED, lookFor } from '../toon3d/looks';
import { PresenterPreview, useAvatars, useRefreshContent } from './shared';

const BLANK: AvatarUpsertInput = {
  name: '',
  title: '',
  themeColor: '#2563EB',
  personalityNotes: '',
  defaultEmotion: 'FRIENDLY',
  entryGesture: 'WAVE',
  exitGesture: 'NOD',
  energy: 1,
  appearance: {
    build: 'regular',
    top: 'polo',
    bottom: 'trousers',
    shoes: '#3B2B25',
    skin: '#C68B5E',
    hair: '#2B1B12',
    hairStyle: 'short',
    outfit: '#2563EB',
    shirt: '#FFFFFF',
    pants: '#2B3A67',
    glasses: false,
    beard: false,
    earrings: false,
    realistic: 'female',
    toon3d: true,
  },
  voiceGender: 'female',
  voiceLang: 'en-IN',
  voicePitch: 1,
  voiceRate: 1,
};

const toInput = (a: AvatarDto): AvatarUpsertInput => ({
  name: a.name,
  title: a.title,
  themeColor: a.themeColor,
  personalityNotes: a.personalityNotes,
  defaultEmotion: a.defaultEmotion,
  entryGesture: a.entryGesture,
  exitGesture: a.exitGesture,
  energy: a.energy,
  // There is no cartoon choice: a presenter without a model gets its voice's one.
  appearance: {
    ...a.appearance,
    realistic: a.appearance.realistic ?? (a.voice.gender === 'male' ? 'male' : 'female'),
    toon3d: true,
  },
  voiceGender: a.voice.gender,
  voiceLang: a.voice.lang,
  voicePitch: a.voice.pitch,
  voiceRate: a.voice.rate,
});

const toPreview = (form: AvatarUpsertInput): AvatarDto => ({
  id: 'preview',
  name: form.name || 'Presenter',
  title: form.title,
  themeColor: form.themeColor,
  personalityNotes: form.personalityNotes,
  defaultEmotion: form.defaultEmotion,
  entryGesture: form.entryGesture,
  exitGesture: form.exitGesture,
  energy: form.energy,
  appearance: form.appearance,
  voice: {
    gender: form.voiceGender,
    lang: form.voiceLang,
    pitch: form.voicePitch,
    rate: form.voiceRate,
  },
});

export function AvatarsPage(): ReactElement {
  const avatars = useAvatars();
  const refresh = useRefreshContent();
  const [editing, setEditing] = useState<AvatarDto | 'new' | null>(null);
  const [live, setLive] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (avatars.isLoading) return <Loading />;
  if (avatars.isError || !avatars.data) return <ErrorNote>{errorMessage(avatars.error)}</ErrorNote>;

  const remove = async (avatar: AvatarDto) => {
    if (
      !(await askConfirm(`Delete the presenter ${avatar.name}?`, {
        title: 'Delete presenter?',
        confirmLabel: 'Delete',
        danger: true,
      }))
    )
      return;
    setError('');
    try {
      await api.del(`/admin/avatars/${avatar.id}`);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <PageHeader
        title="Presenters"
        subtitle="Built-in animated presenters. Each has its own look, voice and manner."
        actions={
          <Button variant="primary" onClick={() => setEditing('new')}>
            + New presenter
          </Button>
        }
      />
      <div className="mb-3">
        <ErrorNote>{error}</ErrorNote>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {avatars.data.map((avatar) => (
          <Card key={avatar.id} className="!p-0 overflow-hidden">
            <div
              className="h-48"
              style={{
                background: `radial-gradient(ellipse at 50% 110%, ${avatar.themeColor} 0%, #131c3d 75%)`,
              }}
              // Only the card under the pointer animates: a page of 8 to 20 live presenters each
              // redrawing every frame would make the page sluggish.
              onMouseEnter={() => setLive(avatar.id)}
              onMouseLeave={() => setLive((id) => (id === avatar.id ? null : id))}
            >
              <Avatar
                avatar={avatar}
                emotion={avatar.defaultEmotion}
                className="h-full w-full"
                still={live !== avatar.id}
              />
            </div>
            <div className="p-4">
              <p className="font-semibold text-slate-900">{avatar.name}</p>
              <p className="text-sm text-slate-500">{avatar.title}</p>
              <p className="mt-1 text-xs text-slate-500">
                {pretty(avatar.defaultEmotion)} · {avatar.voice.gender} voice ({avatar.voice.lang})
              </p>
              <div className="mt-3 flex gap-2">
                <Button small onClick={() => setEditing(avatar)}>
                  Edit
                </Button>
                <Button small variant="danger" onClick={() => void remove(avatar)}>
                  Delete
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
      {editing && (
        <AvatarForm
          avatar={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            await refresh();
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

function Colour({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}): ReactElement {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-10 cursor-pointer rounded border border-slate-300"
      />
      {label}
    </label>
  );
}

function AvatarForm({
  avatar,
  onClose,
  onSaved,
}: {
  avatar?: AvatarDto;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): ReactElement {
  const [form, setForm] = useState<AvatarUpsertInput>(avatar ? toInput(avatar) : BLANK);
  const [tryEmotion, setTryEmotion] = useState<Emotion>(form.defaultEmotion);
  const [tryGesture, setTryGesture] = useState<{ name: Gesture; nonce: number } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const preview = toPreview(form);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      if (avatar) await api.put(`/admin/avatars/${avatar.id}`, form);
      else await api.post('/admin/avatars', form);
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={avatar ? `Edit ${avatar.name}` : 'New presenter'} onClose={onClose} wide>
      <div className="grid gap-6 lg:grid-cols-[1fr_19rem]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input
                value={form.name}
                maxLength={80}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Role shown to learners">
              <Input
                value={form.title}
                maxLength={80}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </Field>
          </div>
          <Field
            label="Personality notes"
            hint="Used by the AI assistant to match this presenter's tone."
          >
            <Textarea
              value={form.personalityNotes}
              maxLength={500}
              onChange={(e) => setForm({ ...form, personalityNotes: e.target.value })}
            />
          </Field>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Character</p>
            <CharacterPicker
              value={form.appearance.character}
              form={form}
              onChange={(character) => {
                const picked = CHARACTERS.find((c) => c.id === character);
                setForm({
                  ...form,
                  // Another character starts from its own look again.
                  appearance: { ...form.appearance, character, look: undefined },
                  // A new presenter takes the character's voice by default.
                  ...(!avatar && picked
                    ? { voiceGender: picked.figure === 'masculine' ? 'male' : 'female' }
                    : {}),
                });
              }}
            />
          </div>

          <Field
            label="Presented as"
            hint="Realistic 3D needs the model files in apps/web/public/avatars3d; until they are added, the character above is shown as a 3D cartoon."
          >
            <Select
              value={form.appearance.realistic ?? (form.voiceGender === 'male' ? 'male' : 'female')}
              onChange={(e) => {
                setForm({
                  ...form,
                  appearance: {
                    ...form.appearance,
                    realistic: e.target.value === 'male' ? 'male' : 'female',
                    // A realistic model falls back to the 3D cartoon when its files are missing.
                    toon3d: true,
                  },
                });
              }}
            >
              <option value="female">Realistic 3D person (female model)</option>
              <option value="male">Realistic 3D person (male model)</option>
            </Select>
          </Field>

          <LookEditor form={form} setForm={setForm} />

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Default emotion">
              <Select
                value={form.defaultEmotion}
                onChange={(e) => {
                  setForm({ ...form, defaultEmotion: e.target.value as Emotion });
                  setTryEmotion(e.target.value as Emotion);
                }}
              >
                {EMOTIONS.map((x) => (
                  <option key={x} value={x}>
                    {pretty(x)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Entry gesture">
              <Select
                value={form.entryGesture}
                onChange={(e) => setForm({ ...form, entryGesture: e.target.value as Gesture })}
              >
                {GESTURES.map((x) => (
                  <option key={x} value={x}>
                    {pretty(x)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Exit gesture">
              <Select
                value={form.exitGesture}
                onChange={(e) => setForm({ ...form, exitGesture: e.target.value as Gesture })}
              >
                {GESTURES.map((x) => (
                  <option key={x} value={x}>
                    {pretty(x)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={`Energy (${form.energy.toFixed(1)})`}>
              <input
                type="range"
                min={0.5}
                max={1.5}
                step={0.1}
                value={form.energy}
                onChange={(e) => setForm({ ...form, energy: Number(e.target.value) })}
                className="w-full"
              />
            </Field>
            <Field label="Voice">
              <Select
                value={form.voiceGender}
                onChange={(e) =>
                  setForm({ ...form, voiceGender: e.target.value as 'female' | 'male' })
                }
              >
                <option value="female">Female</option>
                <option value="male">Male</option>
              </Select>
            </Field>
            <Field label="Accent">
              <Select
                value={form.voiceLang}
                onChange={(e) => setForm({ ...form, voiceLang: e.target.value })}
              >
                {['en-IN', 'en-US', 'en-GB', 'en-AU'].map((lang) => (
                  <option key={lang}>{lang}</option>
                ))}
              </Select>
            </Field>
            <Field label={`Pitch (${form.voicePitch.toFixed(2)})`}>
              <input
                type="range"
                min={0.5}
                max={1.6}
                step={0.05}
                value={form.voicePitch}
                onChange={(e) => setForm({ ...form, voicePitch: Number(e.target.value) })}
                className="w-full"
              />
            </Field>
            <Field label={`Speed (${form.voiceRate.toFixed(2)})`}>
              <input
                type="range"
                min={0.6}
                max={1.4}
                step={0.05}
                value={form.voiceRate}
                onChange={(e) => setForm({ ...form, voiceRate: Number(e.target.value) })}
                className="w-full"
              />
            </Field>
          </div>
        </div>

        <div className="space-y-3">
          <PresenterPreview
            key={`${tryEmotion}-${tryGesture?.nonce ?? 0}`}
            avatar={{ ...preview, defaultEmotion: tryEmotion }}
            segments={[
              {
                text: `Hello, I am ${preview.name}. This is how I look and sound when I present.`,
                emotion: tryEmotion,
                gesture: tryGesture?.name ?? form.entryGesture,
              },
            ]}
            className="h-72"
          />
          <Field label="Try an emotion">
            <Select value={tryEmotion} onChange={(e) => setTryEmotion(e.target.value as Emotion)}>
              {EMOTIONS.map((x) => (
                <option key={x} value={x}>
                  {pretty(x)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Try a gesture (then press Preview)">
            <Select
              value={tryGesture?.name ?? ''}
              onChange={(e) =>
                setTryGesture({ name: e.target.value as Gesture, nonce: Date.now() })
              }
            >
              <option value="" disabled>
                Choose…
              </option>
              {GESTURES.filter((g) => g !== 'NONE').map((x) => (
                <option key={x} value={x}>
                  {pretty(x)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
      <div className="mt-5 space-y-3">
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={busy || !form.name.trim() || !form.title.trim()}
            onClick={() => void save()}
          >
            Save presenter
          </Button>
        </div>
      </div>
    </Modal>
  );
}

const HAIR_LABEL: Record<(typeof LOOK_HAIR_STYLES)[number], string> = {
  short: 'Short',
  sidePart: 'Side part',
  spikes: 'Spiky',
  curly: 'Curly',
  buzz: 'Buzz cut',
  afro: 'Afro',
  mohawk: 'Mohawk',
  bob: 'Bob',
  long: 'Long',
  designerLong: 'Designer long',
  ponytail: 'Ponytail',
  bun: 'Bun',
  buns: 'Space buns',
  braids: 'Braids',
  hijab: 'Hijab',
  cap: 'Cap',
  beanie: 'Beanie',
  bald: 'Bald',
};
const TOP_LABEL: Record<(typeof LOOK_TOPS)[number], string> = {
  buttonUp: 'Button-up shirt',
  polo: 'Polo',
  tee: 'T-shirt',
  shirt: 'Open shirt over a tee',
  sweater: 'Sweater with collar',
  pullover: 'Pullover',
  turtleneck: 'Turtleneck',
  vest: 'Sweater vest',
  cardigan: 'Cardigan',
  jacket: 'Jacket',
};
const SKIN_TONES = [
  '#F7D8C4',
  '#F2C6A0',
  '#E7B48E',
  '#D59C72',
  '#C68B5E',
  '#A8704A',
  '#7A4A2C',
  '#5A3320',
];
const HAIR_COLOURS = [
  '#1C1311',
  '#3A2418',
  '#6A4428',
  '#8A5A33',
  '#B4442A',
  '#E8C46A',
  '#9CA0A8',
  '#F4F1EA',
];

/** The parts of a look that the 2D drawing of a built presenter also has. */
const SHARED_FIELDS = {
  figure: 'figure',
  build: 'build',
  skin: 'skin',
  hair: 'hair',
  outfit: 'outfit',
  inner: 'shirt',
  bottom: 'bottom',
  pants: 'pants',
  shoes: 'shoes',
  glasses: 'glasses',
  beard: 'beard',
  earrings: 'earrings',
} as const;

/**
 * Everything about how the presenter looks: body, skin, hair, clothes and accessories. It
 * starts from the chosen character (or a plain built presenter) and stores only the changes.
 */
function LookEditor({
  form,
  setForm,
}: {
  form: AvatarUpsertInput;
  setForm: (form: AvatarUpsertInput) => void;
}): ReactElement {
  const appearance: AvatarAppearance = {
    ...form.appearance,
    figure: form.appearance.figure ?? (form.voiceGender === 'male' ? 'masculine' : 'feminine'),
  };
  const now = lookFor(appearance);
  const changed = Object.keys(form.appearance.look ?? {}).length > 0;

  const set = (patch: AvatarLook) => {
    const next: AvatarAppearance = {
      ...form.appearance,
      look: { ...form.appearance.look, ...patch },
    };
    // A built presenter's 2D drawing (shown only without WebGL) follows the same choices.
    if (!next.character) {
      const plain = next as Record<string, unknown>;
      for (const [key, field] of Object.entries(SHARED_FIELDS)) {
        const value = (patch as Record<string, unknown>)[key];
        if (value !== undefined) plain[field] = value;
      }
    }
    setForm({ ...form, appearance: next });
  };

  const group = 'rounded-lg border border-slate-200 p-3';
  const heading = 'mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500';
  const row = 'grid grid-cols-2 items-center gap-3 sm:grid-cols-3';
  const check = (label: string, checked: boolean, onChange: (on: boolean) => void) => (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium text-slate-700">Look</p>
        {changed && (
          <Button
            small
            onClick={() =>
              setForm({ ...form, appearance: { ...form.appearance, look: undefined } })
            }
          >
            {form.appearance.character ? 'Reset to the character’s look' : 'Reset look'}
          </Button>
        )}
      </div>
      <div className="space-y-3">
        <div className={group}>
          <p className={heading}>Body and skin</p>
          <div className={row}>
            <Select
              value={now.figure}
              onChange={(e) => set({ figure: e.target.value as AvatarLook['figure'] })}
              aria-label="Figure"
            >
              <option value="masculine">Masculine figure</option>
              <option value="feminine">Feminine figure</option>
            </Select>
            <Select
              value={now.build}
              onChange={(e) => set({ build: e.target.value as (typeof BUILDS)[number] })}
              aria-label="Build"
            >
              {BUILDS.map((b) => (
                <option key={b} value={b}>
                  {pretty(b.toUpperCase())} build
                </option>
              ))}
            </Select>
            <Colour label="Eyes" value={now.eyes} onChange={(eyes) => set({ eyes })} />
          </div>
          <Swatches
            label="Skin colour"
            options={SKIN_TONES}
            value={now.skin}
            onChange={(skin) => set({ skin })}
          />
          <div className="mt-2">
            {check('Freckles', !!now.freckles, (freckles) => set({ freckles }))}
          </div>
        </div>

        <div className={group}>
          <p className={heading}>Hair</p>
          <div className={row}>
            <Select
              value={now.hairStyle}
              onChange={(e) => set({ hairStyle: e.target.value as AvatarLook['hairStyle'] })}
              aria-label="Hair style"
            >
              {LOOK_HAIR_STYLES.map((h) => (
                <option key={h} value={h}>
                  {HAIR_LABEL[h]}
                </option>
              ))}
            </Select>
            {ACCENTED.has(now.hairStyle) && (
              <Colour
                label={now.hairStyle === 'mohawk' ? 'Crest' : HAIR_LABEL[now.hairStyle]}
                value={now.accent ?? now.hair}
                onChange={(accent) => set({ accent })}
              />
            )}
            {now.figure === 'masculine' && check('Beard', !!now.beard, (beard) => set({ beard }))}
          </div>
          <Swatches
            label="Hair colour"
            options={HAIR_COLOURS}
            value={now.hair}
            onChange={(hair) => set({ hair })}
          />
        </div>

        <div className={group}>
          <p className={heading}>Clothes</p>
          <div className={row}>
            <Select
              value={now.top}
              onChange={(e) => set({ top: e.target.value as AvatarLook['top'] })}
              aria-label="Top"
            >
              {LOOK_TOPS.map((t) => (
                <option key={t} value={t}>
                  {TOP_LABEL[t]}
                </option>
              ))}
            </Select>
            <Colour label="Top" value={now.outfit} onChange={(outfit) => set({ outfit })} />
            {LAYERED.has(now.top) && (
              <Colour
                label={now.top === 'shirt' || now.top === 'cardigan' ? 'Tee under' : 'Shirt under'}
                value={now.inner}
                onChange={(inner) => set({ inner })}
              />
            )}
            {HOODED.has(now.top) && check('Hood', now.hood, (hood) => set({ hood }))}
            {TIED.has(now.top) && check('Tie', !!now.tie, (tie) => set({ tie }))}
            {TIED.has(now.top) && now.tie && (
              <Colour label="Tie" value={now.tie} onChange={(tieColor) => set({ tieColor })} />
            )}
          </div>
          <div className={`${row} mt-3`}>
            <Select
              value={now.bottom}
              onChange={(e) => set({ bottom: e.target.value as (typeof BOTTOMS)[number] })}
              aria-label="Bottoms"
            >
              {BOTTOMS.map((b) => (
                <option key={b} value={b}>
                  {pretty(b.toUpperCase())}
                </option>
              ))}
            </Select>
            <Colour label="Bottoms" value={now.pants} onChange={(pants) => set({ pants })} />
            <Colour
              label={now.bottom === 'skirt' ? 'Tights' : 'Socks'}
              value={now.socks}
              onChange={(socks) => set({ socks })}
            />
            <Colour label="Shoes" value={now.shoes} onChange={(shoes) => set({ shoes })} />
          </div>
        </div>

        <div className={group}>
          <p className={heading}>Accessories</p>
          <div className={row}>
            {check('Glasses', !!now.glasses, (glasses) => set({ glasses }))}
            {now.glasses && (
              <Colour
                label="Frames"
                value={now.glasses}
                onChange={(glassesColor) => set({ glassesColor })}
              />
            )}
            {now.hairStyle !== 'hijab' &&
              check('Earrings', !!now.earrings, (earrings) => set({ earrings }))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Ready-made colours to click, plus a picker for any other colour. */
function Swatches({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
}): ReactElement {
  return (
    <div className="mt-3">
      <p className="mb-1 text-sm text-slate-700">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        {options.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`${label} ${c}`}
            aria-pressed={value.toLowerCase() === c.toLowerCase()}
            onClick={() => onChange(c)}
            className={`h-7 w-7 rounded-full border ${
              value.toLowerCase() === c.toLowerCase()
                ? 'border-brand-600 ring-2 ring-brand-200'
                : 'border-slate-300'
            }`}
            style={{ background: c }}
          />
        ))}
        <Colour label="Other" value={value} onChange={onChange} />
      </div>
    </div>
  );
}

/** The 20 ready-drawn characters, plus "build your own" from the look settings. */
function CharacterPicker({
  value,
  form,
  onChange,
}: {
  value: CharacterId | undefined;
  form: AvatarUpsertInput;
  onChange: (character: CharacterId | undefined) => void;
}): ReactElement {
  const tile = (selected: boolean) =>
    `flex flex-col items-center rounded-xl border p-1 text-xs transition-colors ${
      selected
        ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-200'
        : 'border-slate-200 hover:border-slate-400'
    }`;
  return (
    <div
      role="radiogroup"
      aria-label="Character"
      className="grid max-h-72 grid-cols-4 gap-2 overflow-y-auto pr-1 sm:grid-cols-6"
    >
      {CHARACTERS.map((c) => (
        <button
          key={c.id}
          type="button"
          role="radio"
          aria-checked={value === c.id}
          title={c.look}
          className={tile(value === c.id)}
          onClick={() => onChange(c.id)}
        >
          <span
            className="block h-16 w-full overflow-hidden rounded-lg"
            style={{
              background: `radial-gradient(circle at 50% 80%, ${form.themeColor}, #131c3d)`,
            }}
          >
            <Avatar
              avatar={{
                name: c.name,
                energy: 1,
                themeColor: form.themeColor,
                appearance: { ...form.appearance, character: c.id, look: undefined },
              }}
              still
              portrait
              className="h-full w-full"
            />
          </span>
          <span className="mt-1 truncate font-medium text-slate-700">{c.name}</span>
        </button>
      ))}
      <button
        type="button"
        role="radio"
        aria-checked={!value}
        className={tile(!value)}
        onClick={() => onChange(undefined)}
      >
        <span className="flex h-16 w-full items-center justify-center rounded-lg bg-slate-100 text-2xl text-slate-500">
          ✎
        </span>
        <span className="mt-1 font-medium text-slate-700">Build your own</span>
      </button>
    </div>
  );
}
