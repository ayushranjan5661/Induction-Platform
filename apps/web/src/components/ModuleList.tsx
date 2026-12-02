import type { ModuleSummaryDto, PositionDto } from '@induction/shared';
import type { ReactElement } from 'react';

/**
 * The induction's modules in order, for a learner: finished ones can be replayed, the current
 * one continued, and later ones stay locked (the induction is taken in order) unless HR
 * unlocked all modules for this candidate, when any unfinished module can be started.
 */
export function ModuleList({
  modules,
  position,
  playingId,
  unlocked = false,
  onOpen,
  onReplay,
  onContinue,
  onPlayFromStart,
}: {
  modules: readonly ModuleSummaryDto[];
  position: PositionDto;
  /** The module on stage now, if any. */
  playingId?: string;
  /** HR unlocked all modules: unfinished ones can be opened in any order. */
  unlocked?: boolean;
  onOpen?: (moduleId: string) => void;
  onReplay: (moduleId: string) => void;
  onContinue: () => void;
  onPlayFromStart: () => void;
}): ReactElement {
  const canPlayFromStart = modules[0]?.progress === 'COMPLETED';
  return (
    <div>
      {canPlayFromStart && (
        <button
          type="button"
          onClick={onPlayFromStart}
          className="mb-3 flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan-light"
        >
          <span aria-hidden>⟲</span> Play from the start
        </button>
      )}
      <ol className="space-y-1.5">
        {modules.map((m) => {
          const done = m.progress === 'COMPLETED';
          const current = m.id === position.currentModuleId;
          const playing = m.id === playingId;
          return (
            <li
              key={m.id}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
                playing ? 'border-brand-cyan-light/60 bg-white/10' : 'border-white/10 bg-white/5'
              }`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  done
                    ? 'bg-emerald-400 text-emerald-950'
                    : current
                      ? 'bg-brand-cyan-light text-slate-900'
                      : 'bg-white/10 text-white/50'
                }`}
                aria-hidden
              >
                {done ? '✓' : m.order}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-white">{m.title}</span>
                <span className="block text-xs text-white/55">
                  {playing
                    ? 'Playing now'
                    : done
                      ? 'Completed'
                      : current
                        ? 'In progress'
                        : unlocked
                          ? 'Not started'
                          : 'Unlocks after the module before it'}
                </span>
              </span>
              {done && !playing && (
                <button
                  type="button"
                  onClick={() => onReplay(m.id)}
                  className="rounded-md border border-white/15 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan-light"
                >
                  Replay
                </button>
              )}
              {!done && current && !playing && (
                <button
                  type="button"
                  onClick={onContinue}
                  className="rounded-md bg-brand-cyan-light px-2.5 py-1 text-xs font-semibold text-slate-900 hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  Continue
                </button>
              )}
              {!done && !current && unlocked && onOpen && (
                <button
                  type="button"
                  onClick={() => onOpen(m.id)}
                  className="rounded-md border border-brand-cyan-light/60 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan-light"
                >
                  Start
                </button>
              )}
              {!done && !current && !(unlocked && onOpen) && (
                <span className="text-xs text-white/40" aria-label="Locked">
                  🔒
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
