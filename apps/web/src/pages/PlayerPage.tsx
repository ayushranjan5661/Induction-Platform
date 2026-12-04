/**
 * The induction player. One presenter on a themed stage walks the learner
 * through the steps of a module; questions and acknowledgments pause the
 * flow until they are dealt with. Progress is saved on the server after
 * every step, so closing the tab and coming back resumes in the same place.
 */
import type {
  AttemptResponseDto,
  AvatarDto,
  InductionDto,
  PositionDto,
  QuestionDto,
  StepDto,
} from '@induction/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, animate, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Avatar } from '../avatar/Avatar';
import { WALK_OUT_MS } from '../character/anim/clips/body';
import { api, errorMessage } from '../lib/api';
import { splitBySpeaker } from '../speech/conversation';
import { narrator } from '../speech/narrator';
import { useSound } from '../speech/settings';
import { sfx } from '../speech/sfx';
import { ModuleList } from '../components/ModuleList';
import { usePresenter, type Caption } from '../speech/usePresenter';
import { StageScene, sceneForModule, type SceneName } from '../stage/StageScene';

/** The presenter turns about 15 degrees toward the content on the right. */
const FACE_CONTENT = 0.26;
/** Each step pushes in slowly by this much. */
const PUSH_IN = 1.03;

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

interface Cursor {
  modId: string;
  stepId: string | null;
}

interface TitleCard {
  kicker: string;
  title: string;
  sub: string;
}

const needsFirstClick = (): boolean =>
  typeof navigator !== 'undefined' &&
  'userActivation' in navigator &&
  !navigator.userActivation.hasBeenActive;

export function PlayerPage(): ReactElement {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const replayModuleId = params.get('module');
  const fromStart = params.get('from') === 'start';

  const induction = useQuery({
    queryKey: ['induction'],
    queryFn: () => api.get<InductionDto>('/induction'),
    refetchOnWindowFocus: false,
  });

  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [replay, setReplay] = useState(false);
  /** Playing from the start: replay finished modules in order, then carry on from the saved place. */
  const [chain, setChain] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [started, setStarted] = useState(() => !needsFirstClick());
  const [nonce, setNonce] = useState(0);
  const [paused, setPaused] = useState(false);
  const [card, setCard] = useState<TitleCard | null>(null);
  const [question, setQuestion] = useState<QuestionDto | null>(null);
  const [feedback, setFeedback] = useState<AttemptResponseDto | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [answering, setAnswering] = useState(false);
  const [ackOpen, setAckOpen] = useState(false);
  /** In a conversation: the presenter speaking now, when it is not the step's own presenter. */
  const [speaker, setSpeaker] = useState<AvatarDto | null>(null);
  const [error, setError] = useState('');
  const presenter = usePresenter();
  const { present, gesture, act, clearCues, stop } = presenter;
  const sound = useSound();

  /* Where to begin: the saved position, or a finished module being replayed. */
  const initialised = useRef(false);
  /**
   * Leaves any replay and goes to the learner's saved place, or off the player when there is
   * none. Returns false when it navigated away.
   */
  const resumeSaved = useCallback(
    (position: PositionDto | undefined, options?: { replace?: boolean }): boolean => {
      setReplay(false);
      setChain(false);
      if (position?.currentModuleId) {
        setCursor({ modId: position.currentModuleId, stepId: position.currentStepId });
        return true;
      }
      navigate(position?.status === 'COMPLETED' ? '/complete' : '/welcome', options);
      return false;
    },
    [navigate],
  );

  useEffect(() => {
    // Wait for a fresh copy: a cached one can hold an out-of-date saved step.
    if (!induction.data || !induction.isFetchedAfterMount || initialised.current) return;
    initialised.current = true;
    const { modules, position, access } = induction.data;
    // HR restricted the induction session for this candidate.
    if (!access.induction) {
      navigate('/welcome', { replace: true });
      return;
    }
    const wanted = fromStart
      ? modules[0]
      : replayModuleId
        ? modules.find((m) => m.id === replayModuleId)
        : undefined;
    if (wanted?.progress === 'COMPLETED') {
      setReplay(true);
      setChain(fromStart);
      setCursor({ modId: wanted.id, stepId: null });
    } else {
      resumeSaved(position, { replace: true });
    }
  }, [
    induction.data,
    induction.isFetchedAfterMount,
    replayModuleId,
    fromStart,
    resumeSaved,
    navigate,
  ]);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const stepsQuery = useQuery({
    queryKey: ['steps', cursor?.modId],
    queryFn: () => api.get<StepDto[]>(`/modules/${cursor?.modId}/steps`),
    enabled: cursor !== null,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const steps = stepsQuery.data;
  const found = steps && cursor?.stepId ? steps.findIndex((s) => s.id === cursor.stepId) : 0;
  const idx = Math.max(0, found ?? 0);
  // The saved step is not in the cached list (the module was republished meanwhile): fetch the
  // steps again once rather than silently restarting the module from step 0.
  const [refetchedFor, setRefetchedFor] = useState<string | null>(null);
  const missingStepId = found === -1 && cursor?.stepId ? cursor.stepId : null;
  const waitingForSteps =
    missingStepId !== null && (refetchedFor !== missingStepId || stepsQuery.isFetching);
  const { refetch: refetchSteps } = stepsQuery;
  useEffect(() => {
    if (missingStepId && refetchedFor !== missingStepId) {
      setRefetchedFor(missingStepId);
      void refetchSteps();
    }
  }, [missingStepId, refetchedFor, refetchSteps]);
  const step = waitingForSteps ? undefined : steps?.[idx];
  const mod = induction.data?.modules.find((m) => m.id === cursor?.modId);
  const avatar: AvatarDto | undefined = step
    ? (induction.data?.avatars[step.avatarId] ?? mod?.avatar)
    : mod?.avatar;

  // Latest values for callbacks that outlive a render.
  const data = induction.data;
  const latest = useRef({ steps, idx, step, cursor, replay, chain, avatar, mod, data });
  latest.current = { steps, idx, step, cursor, replay, chain, avatar, mod, data };

  // Side-by-side layout (presenter left, content right) from the md breakpoint up.
  const wide = useMediaQuery('(min-width: 768px)');

  // Slow push-in on the presenter during each step: ease back, then creep in.
  const pushRef = useRef<HTMLDivElement>(null);
  const pushStep = step?.id;
  useEffect(() => {
    const el = pushRef.current;
    if (!el || !pushStep || REDUCED_MOTION) return;
    let forward: { stop: () => void } | null = null;
    let live = true;
    const back = animate(el, { scale: 1 }, { duration: 0.3 });
    void back.then(() => {
      if (live) forward = animate(el, { scale: PUSH_IN }, { duration: 24, ease: 'linear' });
    });
    return () => {
      live = false;
      back.stop();
      forward?.stop();
    };
  }, [pushStep, started]);

  /** Marks the current step done and moves to wherever the server says is next. */
  const completing = useRef<string | null>(null);
  /** The step the open question belongs to, so a click on a closing panel cannot advance the next step. */
  const questionStep = useRef('');
  const complete = useCallback(
    async (forStepId?: string) => {
      const now = latest.current;
      if (!now.step || !now.steps || !now.cursor) return;
      // A click on a panel that is already closing belongs to the previous step.
      if (forStepId && forStepId !== now.step.id) return;
      // A second click while the first is still saving must not skip a step.
      if (completing.current === now.step.id) return;
      completing.current = now.step.id;
      if (now.replay) {
        const next = now.steps[now.idx + 1];
        if (next) {
          setCursor({ modId: now.cursor.modId, stepId: next.id });
          return;
        }
        // End of a replayed module. Playing from the start goes on to the next finished module,
        // then back to the saved place; a single replay returns to the overview.
        const modules = now.data?.modules ?? [];
        const at = modules.findIndex((m) => m.id === now.cursor?.modId);
        const following = modules[at + 1];
        if (!now.chain) {
          navigate('/welcome');
        } else if (following?.progress === 'COMPLETED') {
          setCursor({ modId: following.id, stepId: null });
        } else {
          resumeSaved(now.data?.position);
        }
        return;
      }
      try {
        const position = await api.post<PositionDto>('/progress', { stepId: now.step.id });
        if (position.status === 'COMPLETED' || !position.currentModuleId) {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['induction'] }),
            queryClient.invalidateQueries({ queryKey: ['summary'] }),
          ]);
          // The user may have left with "Save and exit" while this was saving.
          if (!mounted.current) return;
          sfx.fanfare();
          navigate('/complete');
          return;
        }
        // Keep the saved position fresh so "Resume" never starts from an old step.
        void queryClient.invalidateQueries({ queryKey: ['induction'] });
        if (!mounted.current) return;
        // The learner opened a replay from the menu while this was saving: the step is saved,
        // and the replay keeps the stage ("Back to my place" reads the refreshed position).
        if (latest.current.replay) return;
        setCursor({ modId: position.currentModuleId, stepId: position.currentStepId });
      } catch (err) {
        completing.current = null;
        setError(errorMessage(err));
      }
    },
    [navigate, queryClient, resumeSaved],
  );

  /** After an error: ask the server where this learner really is and carry on from there. */
  const recover = async () => {
    setError('');
    try {
      const fresh = await api.get<InductionDto>('/induction');
      queryClient.setQueryData(['induction'], fresh);
      if (!latest.current.replay && fresh.position.currentModuleId) {
        setCursor({ modId: fresh.position.currentModuleId, stepId: fresh.position.currentStepId });
      }
      setNonce((n) => n + 1);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  /** Jumps to the first step of a finished module, or back to the saved place, from the menu. */
  const goTo = (target: { replayId: string; chain: boolean } | 'saved') => {
    if (answering) return;
    setMenuOpen(false);
    stop();
    if (target === 'saved') {
      if (!resumeSaved(induction.data?.position)) return;
    } else {
      setReplay(true);
      setChain(target.chain);
      setCursor({ modId: target.replayId, stepId: null });
    }
    // Restart even when the target is the step already on stage.
    setNonce((n) => n + 1);
  };

  /** Starts an unfinished module out of order (only offered when HR unlocked all modules). */
  const openModule = async (moduleId: string) => {
    if (answering) return;
    setMenuOpen(false);
    stop();
    setError('');
    try {
      const position = await api.post<PositionDto>(`/modules/${moduleId}/open`);
      await queryClient.invalidateQueries({ queryKey: ['induction'] });
      if (!mounted.current) return;
      if (!resumeSaved(position)) return;
      setNonce((n) => n + 1);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  /* Play the current step. */
  const stepId = step?.id;
  useEffect(() => {
    if (!stepId || !started) return;
    const now = latest.current;
    const current = now.step;
    const who = now.avatar;
    if (!current || !who || !now.steps) return;
    let alive = true;
    completing.current = null;
    setPaused(false);
    setQuestion(null);
    setFeedback(null);
    setPicked(null);
    setAckOpen(false);
    setSpeaker(null);
    // The step's presenter may differ from the last one; it must not replay their last cue.
    // (The stage swap waits for the exit animation, so this lands before it appears.)
    clearCues();
    setCard(null);
    setError('');

    void (async () => {
      const first = now.idx === 0;
      const last = now.idx === (now.steps?.length ?? 0) - 1;

      if (now.replay && (current.type === 'QUESTION' || current.type === 'ACKNOWLEDGMENT')) {
        await complete();
        return;
      }

      if (first && now.mod) {
        setCard({
          kicker: `Module ${now.mod.order}`,
          title: now.mod.title,
          sub: `With ${who.name}, ${who.title}`,
        });
        sfx.whoosh();
        // The presenter starts walking in from the side just before the card lifts.
        if (!(await narrator.wait(1700)) || !alive) return;
        act('walkIn');
        const ok = await narrator.wait(600);
        if (alive) setCard(null);
        if (!ok || !alive) return;
        if (!(await narrator.wait(REDUCED_MOTION ? 0 : 1900)) || !alive) return;
        gesture(who.entryGesture);
        if (!(await narrator.wait(700)) || !alive) return;
      } else if (current.type === 'TRANSITION') {
        sfx.whoosh();
      }

      if (current.type === 'QUESTION') {
        const { question: q } = await api.get<{ question: QuestionDto | null }>(
          `/steps/${current.id}/question`,
        );
        if (!alive) return;
        if (!q) {
          await complete();
          return;
        }
        questionStep.current = current.id;
        setQuestion(q);
        if (!q.resolved) {
          const asked = await present(
            [{ text: q.text, emotion: 'FRIENDLY', gesture: 'THINK' }],
            who,
          );
          if (asked && alive) act('listen');
        }
        return; // Waits for the learner.
      }

      if (current.segments.length > 0) {
        // A conversation: each speaker turn brings that presenter on stage (all 2D characters).
        // Even a single turn by another presenter must swap, or the wrong face speaks.
        const turns = splitBySpeaker(current.segments);
        let onStage = who.id;
        for (const turn of turns) {
          const voice = (turn.speakerId && now.data?.avatars[turn.speakerId]) || who;
          if (voice.id !== onStage) {
            clearCues();
            setSpeaker(voice.id === who.id ? null : voice);
            onStage = voice.id;
            if (!(await narrator.wait(REDUCED_MOTION ? 150 : 800)) || !alive) return;
          }
          const finished = await present(turn.segments, voice);
          if (!finished || !alive) return;
        }
        if (onStage !== who.id) {
          clearCues();
          setSpeaker(null);
          if (!(await narrator.wait(REDUCED_MOTION ? 150 : 700)) || !alive) return;
        }
      }

      if (current.type === 'ACKNOWLEDGMENT' && !current.acknowledged) {
        setAckOpen(true);
        return; // Waits for the learner.
      }

      if (last && who.exitGesture !== 'NONE') {
        gesture(who.exitGesture);
        if (!(await narrator.wait(1300)) || !alive) return;
      }
      if (last && !now.replay) {
        act('walkOut');
        if (!(await narrator.wait(REDUCED_MOTION ? 0 : WALK_OUT_MS)) || !alive) return;
      }
      await complete();
    })().catch((err: unknown) => {
      if (alive) setError(errorMessage(err));
    });

    return () => {
      alive = false;
      stop();
    };
  }, [stepId, nonce, started, complete, present, gesture, act, clearCues, stop]);

  const togglePause = useCallback(() => {
    setPaused((was) => {
      if (was) narrator.resume();
      else narrator.pause();
      return !was;
    });
  }, []);

  const fullscreen = useFullscreen();
  const toggleFullscreen = fullscreen.toggle;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (event.code === 'Space' && tag !== 'BUTTON') {
        event.preventDefault();
        togglePause();
      } else if (event.code === 'KeyF' && !event.repeat) {
        event.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePause, toggleFullscreen]);

  const answer = async (optionId: string) => {
    if (!question || !avatar || answering || question.resolved) return;
    setAnswering(true);
    setError('');
    stop();
    // Stopping clears the narrator's pause, so the button must not keep showing "Play".
    setPaused(false);
    try {
      const res = await api.post<AttemptResponseDto>(`/questions/${question.id}/attempts`, {
        optionId,
      });
      const correct = res.result === 'CORRECT';
      if (correct) {
        sfx.correct();
        act('nod', 'thumbsUp');
      } else {
        sfx.wrong();
        act('think');
      }
      setPicked(optionId);
      setFeedback(res);
      setQuestion({
        ...question,
        attemptsUsed: question.attemptsUsed + 1,
        disabledOptionIds: correct
          ? question.disabledOptionIds
          : [...question.disabledOptionIds, optionId],
        resolved: res.result !== 'HINT',
        hintText: res.hintText,
        correctOptionId: res.correctOptionId ?? (correct ? optionId : null),
      });
      setAnswering(false);
      await present([res.clip], avatar);
    } catch (err) {
      setAnswering(false);
      setError(errorMessage(err));
    }
  };

  const acknowledge = async () => {
    if (!cursor || !step) return;
    try {
      await api.post('/acknowledgments', { moduleId: cursor.modId, topic: step.topic });
      sfx.correct();
      setAckOpen(false);
      await complete();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (induction.isError || stepsQuery.isError) {
    return (
      <Shell scene="office">
        <div className="m-auto max-w-md rounded-2xl bg-ink-950/85 p-6 text-center backdrop-blur">
          <p>{errorMessage(induction.error ?? stepsQuery.error)}</p>
          <Link to="/welcome" className="mt-4 inline-block underline">
            Back to the overview
          </Link>
        </div>
      </Shell>
    );
  }
  if (!steps || !step || !avatar || !mod || !induction.data) {
    return (
      <Shell scene="office">
        <p className="m-auto rounded-full bg-ink-950/75 px-5 py-2 text-blue-100 backdrop-blur">
          Setting the stage…
        </p>
      </Shell>
    );
  }

  const theme = avatar.themeColor;
  const onStage = speaker ?? avatar;
  const view = presenter.view;
  const modules = induction.data.modules;

  return (
    <Shell scene={sceneForModule(mod.order)}>
      {/* Top bar */}
      <header className="relative z-20 border-b border-white/[0.06] bg-ink-950/85 backdrop-blur">
        <div className="flex items-center justify-between gap-4 px-6 pb-3 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="h-9 w-1 shrink-0 rounded-full"
              style={{ backgroundColor: theme }}
              aria-hidden
            />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                Module {mod.order} of {modules.length}
                {replay && ' · Replay'}
              </p>
              <p className="truncate text-lg font-semibold leading-tight text-white">{mod.title}</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <ol className="hidden items-center gap-1.5 md:flex" aria-label="Modules">
              {modules.map((m) => (
                <li
                  key={m.id}
                  title={m.title}
                  aria-current={m.id === mod.id ? 'step' : undefined}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    m.id === mod.id
                      ? 'w-7 bg-brand-cyan-light'
                      : m.progress === 'COMPLETED'
                        ? 'w-3 bg-emerald-400/90'
                        : 'w-3 bg-white/15'
                  }`}
                />
              ))}
            </ol>
            <Link
              to="/welcome"
              className="rounded-lg border border-white/10 bg-white/5 px-3.5 py-1.5 text-sm font-medium text-slate-200 transition-colors hover:border-white/20 hover:bg-white/10 hover:text-white"
            >
              Save and exit
            </Link>
          </div>
        </div>
        <div className="h-[3px] w-full bg-white/[0.06]" aria-hidden>
          <div
            className="h-full transition-all duration-500"
            style={{ width: `${((idx + 1) / steps.length) * 100}%`, backgroundColor: theme }}
          />
        </div>
      </header>

      {/* Stage: the presenter on the left (centred at 30% of the width), content on the right.
          On narrow screens the presenter is on top and the content below. */}
      <div className="relative z-10 min-h-0 flex-1">
        {/* Step title: a small chip at the top left that fades after a few seconds. */}
        <AnimatePresence>
          <motion.div
            key={step.id}
            className="pointer-events-none absolute left-4 top-3 z-30 sm:left-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 1, 0] }}
            exit={{ opacity: 0, transition: { duration: 0.3 } }}
            transition={{ duration: 3.6, times: [0, 0.08, 0.85, 1] }}
          >
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-ink-950/75 py-1 pl-1.5 pr-3.5 shadow-lg backdrop-blur-md">
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white"
                style={{ backgroundColor: theme }}
              >
                {idx + 1}/{steps.length}
              </span>
              <h1 className="text-sm font-semibold text-white">{step.title}</h1>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Presenter */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[50%] md:inset-y-0 md:left-0 md:h-auto md:w-[60%]">
          {/* A soft pool of light behind the presenter draws the eye to them. */}
          <div
            className="absolute inset-x-[10%] bottom-0 top-[6%] rounded-[50%] bg-[radial-gradient(ellipse_at_50%_45%,rgba(255,250,235,0.34),rgba(255,250,235,0.1)_45%,transparent_70%)]"
            aria-hidden
          />
          {/* Soft contact shadow: the presenter's floor sits 4% of the box above its bottom. */}
          <div
            className="absolute bottom-[4%] left-1/2 h-6 w-[min(10rem,34%)] -translate-x-1/2 translate-y-1/2 rounded-[50%] bg-black/40 blur-md"
            aria-hidden
          />
          {/* Slow push-in during each step (restarted per step). */}
          <div ref={pushRef} className="absolute inset-0 origin-[50%_60%]">
            <AnimatePresence mode="wait">
              <motion.div
                key={onStage.id}
                className="absolute inset-0"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <Avatar
                  avatar={onStage}
                  emotion={view.emotion}
                  gesture={view.gesture}
                  action={view.action}
                  speaking={view.voiced && !paused}
                  mouthCue={view.mouthCue}
                  word={view.word}
                  framing="stage"
                  facing={wide ? FACE_CONTENT : 0}
                  className="h-full w-full drop-shadow-[0_10px_24px_rgba(0,0,0,0.35)]"
                />
              </motion.div>
            </AnimatePresence>
          </div>
          {/* Name tag: a lower third that stays on screen; it slides in again when another
              presenter takes over. */}
          <AnimatePresence mode="wait">
            {!card && (
              <motion.div
                key={onStage.id}
                className="absolute bottom-3 left-4 z-10 sm:left-6 md:bottom-6"
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.35 }}
              >
                <div className="flex items-stretch overflow-hidden rounded-lg shadow-xl">
                  <span className="w-1.5" style={{ backgroundColor: theme }} aria-hidden />
                  <div className="bg-ink-950/85 px-4 py-2 backdrop-blur">
                    <p className="text-base font-semibold leading-tight text-white">
                      {onStage.name}
                    </p>
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-300">
                      {onStage.title}
                    </p>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Content: the question or acknowledgment panel. */}
        <div className="absolute inset-x-4 bottom-2 top-[51%] z-20 flex items-start justify-center md:inset-x-auto md:bottom-4 md:left-[45%] md:right-[3%] md:top-14 md:items-center">
          <AnimatePresence mode="wait">
            {question ? (
              <QuestionPanel
                key={question.id}
                question={question}
                feedback={feedback}
                picked={picked}
                busy={answering}
                onAnswer={(id) => void answer(id)}
                onContinue={() => void complete(questionStep.current)}
              />
            ) : ackOpen && step.ackText ? (
              <AckPanel key="ack" text={step.ackText} onConfirm={acknowledge} />
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      {/* Captions */}
      <div className="relative z-20 flex min-h-16 items-end justify-center px-6 pb-3">
        {sound.captions && view.caption && !card && (
          <Captions caption={view.caption} accent={theme} />
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="relative z-30 mx-auto mb-2 flex max-w-xl items-center gap-3 rounded-lg bg-red-600 px-4 py-2 text-sm"
        >
          <span className="flex-1">{error}</span>
          <button
            type="button"
            className="rounded bg-white/20 px-2 py-1 hover:bg-white/30"
            onClick={() => void recover()}
          >
            Try again
          </button>
        </div>
      )}

      {/* Controls */}
      <footer className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] bg-ink-950/80 px-6 py-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <ControlButton onClick={togglePause} label={paused ? 'Play' : 'Pause'} primary>
            <Icon name={paused ? 'play' : 'pause'} />
          </ControlButton>
          <ControlButton
            // Not while an answer is saving: its result would land on the restarted step.
            onClick={() => !answering && setNonce((n) => n + 1)}
            label="Replay this step"
          >
            <Icon name="replay" />
          </ControlButton>
          {replay && (
            <>
              <ControlButton
                label="Previous step"
                onClick={() => {
                  // Replay skips questions and acknowledgments forward on its own, so stepping
                  // back onto one would bounce straight here again: go to the step before it.
                  const back = steps
                    .slice(0, Math.max(0, idx))
                    .reverse()
                    .find((s) => s.type !== 'QUESTION' && s.type !== 'ACKNOWLEDGMENT');
                  if (back) setCursor({ modId: mod.id, stepId: back.id });
                }}
              >
                <Icon name="prev" />
              </ControlButton>
              <ControlButton label="Next step" onClick={() => void complete()}>
                <Icon name="next" />
              </ControlButton>
            </>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            className="flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 text-sm font-medium text-slate-200 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan-light"
          >
            <Icon name="list" />
            Modules
          </button>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/5 pl-1 pr-3">
            <button
              type="button"
              onClick={() => sound.set({ muted: !sound.muted })}
              aria-label={sound.muted ? 'Unmute' : 'Mute'}
              title={sound.muted ? 'Unmute' : 'Mute'}
              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-200 hover:bg-white/10 hover:text-white"
            >
              <Icon name={sound.muted || sound.volume === 0 ? 'muted' : 'volume'} />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={sound.muted ? 0 : sound.volume}
              onChange={(e) => sound.set({ volume: Number(e.target.value), muted: false })}
              aria-label="Volume"
              className="h-1 w-24 cursor-pointer accent-brand-cyan-light"
            />
          </div>
          <ToggleChip on={sound.captions} onClick={() => sound.set({ captions: !sound.captions })}>
            <Icon name="cc" />
            Captions
          </ToggleChip>
          {fullscreen.supported && (
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-pressed={fullscreen.active}
              aria-label={fullscreen.active ? 'Exit full screen' : 'Full screen'}
              title={fullscreen.active ? 'Exit full screen (F)' : 'Full screen (F)'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan-light"
            >
              <Icon name={fullscreen.active ? 'exitFullscreen' : 'fullscreen'} />
            </button>
          )}
        </div>
      </footer>

      {/* Modules menu: replay a finished module, play from the start, or go back to the saved place. */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            className="absolute inset-0 z-30 flex items-end justify-start bg-slate-950/50 p-4 pb-20 sm:p-6 sm:pb-20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMenuOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-label="Modules"
              className="max-h-[70vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-ink-950/95 p-4 shadow-2xl"
              initial={{ y: 16 }}
              animate={{ y: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">Modules</h2>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close"
                  className="rounded-md px-2 py-1 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  ✕
                </button>
              </div>
              <ModuleList
                modules={modules}
                position={induction.data.position}
                playingId={mod.id}
                unlocked={induction.data.access.allModulesUnlocked}
                onOpen={(id) => void openModule(id)}
                onReplay={(id) => goTo({ replayId: id, chain: false })}
                onContinue={() => goTo('saved')}
                onPlayFromStart={() => {
                  const first = modules[0];
                  if (first) goTo({ replayId: first.id, chain: true });
                }}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Module title card */}
      <AnimatePresence>
        {card && (
          <motion.div
            className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-slate-950/70 text-center backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
          >
            <motion.div
              className="h-1 rounded-full"
              style={{ backgroundColor: theme }}
              initial={{ width: 0 }}
              animate={{ width: 220 }}
              transition={{ duration: 0.8 }}
            />
            <motion.p
              className="mt-6 text-sm font-medium uppercase tracking-[0.3em] text-white/70"
              initial={{ y: 16, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.15 }}
            >
              {card.kicker}
            </motion.p>
            <motion.h2
              className="mt-2 px-6 text-4xl font-semibold sm:text-5xl"
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.3 }}
            >
              {card.title}
            </motion.h2>
            <motion.p
              className="mt-3 text-white/75"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
            >
              {card.sub}
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Browsers only allow sound after a click, so a fresh page load starts here. */}
      {!started && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/75 backdrop-blur">
          <button
            type="button"
            onClick={() => {
              sfx.click();
              setStarted(true);
            }}
            className="rounded-full bg-white px-8 py-4 text-lg font-semibold text-slate-900 shadow-xl hover:bg-blue-50"
          >
            ▶ {replay ? 'Play module' : 'Continue your induction'}
          </button>
          <p className="mt-3 text-sm text-white/70">Turn your sound on. Captions are available.</p>
        </div>
      )}
    </Shell>
  );
}

/* ------------------------------------------------------------------ */

function useMediaQuery(query: string): boolean {
  const get = () => typeof window !== 'undefined' && window.matchMedia?.(query).matches === true;
  const [on, setOn] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const sync = () => setOn(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [query]);
  return on;
}

function Shell({ scene, children }: { scene: SceneName; children: React.ReactNode }): ReactElement {
  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-ink-950 text-white">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {/* Illustrated backdrop; crossfades when the module changes scene. */}
        <AnimatePresence initial={false}>
          <motion.div
            key={scene}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.9 }}
          >
            {/* Softened (blurred, less saturated) so the presenter and content stand out;
                scaled a little so the blur has no soft edges. */}
            <div className="absolute inset-0 scale-[1.04] [filter:blur(5px)_saturate(0.75)]">
              <StageScene scene={scene} />
            </div>
          </motion.div>
        </AnimatePresence>
        {/* Soft vignette */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_40%_50%,transparent_50%,rgba(6,10,24,0.55)_100%)]" />
        {/* Soft shade at the top and bottom so the bars, title and captions stay readable. */}
        <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-ink-950/45 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-ink-950/50 to-transparent" />
      </div>
      {children}
    </div>
  );
}

function Captions({ caption, accent }: { caption: Caption; accent: string }): ReactElement {
  const { text, from, to, wordFrom, wordTo } = caption;
  const hasWord = wordTo > wordFrom && wordFrom >= from && wordTo <= to;
  return (
    <p
      aria-live="off"
      className="line-clamp-2 w-full px-5 py-2 text-center text-base font-medium leading-snug [text-shadow:0_1px_2px_rgba(0,0,0,0.9),0_0_10px_rgba(0,0,0,0.7)] md:w-[60%] md:text-lg"
    >
      {hasWord ? (
        <>
          <span className="text-white">{text.slice(from, wordFrom)}</span>
          <span className="font-semibold" style={{ color: accent, filter: 'brightness(1.35)' }}>
            {text.slice(wordFrom, wordTo)}
          </span>
          <span className="text-white/85">{text.slice(wordTo, to)}</span>
        </>
      ) : (
        text.slice(from, to)
      )}
    </p>
  );
}

type IconName =
  | 'play'
  | 'pause'
  | 'replay'
  | 'prev'
  | 'next'
  | 'volume'
  | 'muted'
  | 'cc'
  | 'list'
  | 'fullscreen'
  | 'exitFullscreen';

/**
 * Full screen for the whole player page. Tracks the browser's own state, so pressing Esc
 * keeps the button in step, and leaves full screen when the player closes (e.g. "Save and exit").
 * Hidden where the browser can't do it (iPhone Safari).
 */
function useFullscreen(): { supported: boolean; active: boolean; toggle: () => void } {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  const [active, setActive] = useState(
    () => typeof document !== 'undefined' && document.fullscreenElement !== null,
  );

  useEffect(() => {
    if (!supported) return;
    const onChange = () => setActive(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [supported]);

  const toggle = useCallback(() => {
    if (!supported) return;
    // Refused requests (no user gesture, browser policy) just leave the page as it is.
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  }, [supported]);

  return { supported, active, toggle };
}

/** Small line icons so every control matches (emoji render differently on each OS). */
function Icon({ name }: { name: IconName }): ReactElement {
  const paths: Record<IconName, ReactElement> = {
    play: <path d="M7 5v14l11-7z" fill="currentColor" stroke="none" />,
    pause: (
      <>
        <rect x="6.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none" />
        <rect x="14" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none" />
      </>
    ),
    replay: (
      <>
        <path d="M4 12a8 8 0 1 0 2.4-5.7" />
        <path d="M4 4v4.5h4.5" />
      </>
    ),
    prev: (
      <>
        <path d="M6 5v14" />
        <path d="M18 5 9 12l9 7z" fill="currentColor" />
      </>
    ),
    next: (
      <>
        <path d="M18 5v14" />
        <path d="M6 5l9 7-9 7z" fill="currentColor" />
      </>
    ),
    volume: (
      <>
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        <path d="M15.5 9a4 4 0 0 1 0 6" />
        <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
      </>
    ),
    muted: (
      <>
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        <path d="m16 9.5 5 5M21 9.5l-5 5" />
      </>
    ),
    cc: (
      <>
        <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
        <path d="M10.5 10.2a2.2 2.2 0 1 0 0 3.6M17 10.2a2.2 2.2 0 1 0 0 3.6" />
      </>
    ),
    list: (
      <>
        <path d="M9 6.5h11M9 12h11M9 17.5h11" />
        <circle cx="4.5" cy="6.5" r="1.2" fill="currentColor" />
        <circle cx="4.5" cy="12" r="1.2" fill="currentColor" />
        <circle cx="4.5" cy="17.5" r="1.2" fill="currentColor" />
      </>
    ),
    fullscreen: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
    exitFullscreen: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
  };
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px]"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {paths[name]}
    </svg>
  );
}

function ControlButton({
  label,
  onClick,
  primary = false,
  children,
}: {
  label: string;
  onClick: () => void;
  primary?: boolean;
  children: React.ReactNode;
}): ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
        primary
          ? 'bg-white text-ink-900 hover:bg-brand-cyan-light'
          : 'border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

function ToggleChip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}): ReactElement {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${
        on
          ? 'border-brand-cyan-light/40 bg-brand-cyan/20 text-brand-cyan-light'
          : 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

const sidePanel =
  'max-h-full w-full max-w-[34rem] overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-2xl';

function QuestionPanel({
  question,
  feedback,
  picked,
  busy,
  onAnswer,
  onContinue,
}: {
  question: QuestionDto;
  feedback: AttemptResponseDto | null;
  picked: string | null;
  busy: boolean;
  onAnswer: (optionId: string) => void;
  onContinue: () => void;
}): ReactElement {
  const attemptsLeft = Math.max(0, 2 - question.attemptsUsed);
  return (
    <motion.section
      className={sidePanel}
      initial={{ opacity: 0, x: 60 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 60 }}
      aria-label="Quick check"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Quick check</p>
      <h3 className="mt-1 text-lg font-semibold leading-snug">{question.text}</h3>
      <ul className="mt-4 space-y-2">
        {question.options.map((option, i) => {
          const isCorrect = question.correctOptionId === option.id;
          const isWrong = question.disabledOptionIds.includes(option.id);
          const state = isCorrect
            ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
            : isWrong
              ? 'border-red-200 bg-red-50 text-red-400 line-through'
              : question.resolved
                ? 'border-slate-200 text-slate-400'
                : 'border-slate-300 hover:border-brand-600 hover:bg-brand-100/50';
          return (
            <li key={option.id}>
              <button
                type="button"
                disabled={busy || question.resolved || isWrong}
                onClick={() => onAnswer(option.id)}
                className={`flex w-full items-start gap-3 rounded-xl border-2 px-3 py-2.5 text-left text-sm transition-colors disabled:cursor-default ${state}`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700 no-underline">
                  {isCorrect ? '✓' : isWrong ? '✕' : String.fromCharCode(65 + i)}
                </span>
                <span>{option.text}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {!question.resolved && question.hintText && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <strong>Hint:</strong> {question.hintText} You have one more try.
        </p>
      )}
      {!question.resolved && !question.hintText && (
        <p className="mt-3 text-xs text-slate-500">
          {attemptsLeft} {attemptsLeft === 1 ? 'try' : 'tries'} left
        </p>
      )}
      {question.resolved && (
        <div className="mt-4">
          {feedback?.result === 'CORRECT' ||
          (!feedback &&
            picked === null &&
            question.attemptsUsed > 0 &&
            question.disabledOptionIds.length < question.attemptsUsed) ? (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900">
              Correct, well done!
            </p>
          ) : (
            <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-800">
              The correct answer is highlighted above.
            </p>
          )}
          {feedback?.explanation && (
            <p className="mt-2 text-sm text-slate-700">{feedback.explanation}</p>
          )}
          <button
            type="button"
            onClick={onContinue}
            className="mt-4 w-full rounded-xl bg-brand-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700"
          >
            Continue
          </button>
        </div>
      )}
    </motion.section>
  );
}

function AckPanel({
  text,
  onConfirm,
}: {
  text: string;
  onConfirm: () => Promise<void>;
}): ReactElement {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <motion.section
      className={sidePanel}
      initial={{ opacity: 0, x: 60 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 60 }}
      aria-label="Acknowledgment"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Acknowledgment</p>
      <h3 className="mt-1 text-lg font-semibold">Please confirm</h3>
      <p className="mt-3 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm leading-relaxed text-slate-800">
        {text}
      </p>
      <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
        />
        <span>I have read and understood this, and I agree to follow it.</span>
      </label>
      <button
        type="button"
        disabled={!checked || busy}
        onClick={() => {
          // Stays disabled until the request finishes, so a slow network cannot send it twice.
          setBusy(true);
          void onConfirm().finally(() => setBusy(false));
        }}
        className="mt-4 w-full rounded-xl bg-brand-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700 disabled:bg-slate-300"
      >
        I acknowledge
      </button>
      <p className="mt-2 text-xs text-slate-500">
        Your confirmation is recorded with today's date.
      </p>
    </motion.section>
  );
}
