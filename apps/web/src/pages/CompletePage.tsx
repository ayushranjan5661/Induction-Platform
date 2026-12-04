import { Logo } from '../components/Logo';
import { BackToPanel } from '../components/BackToPanel';
import type { SummaryDto } from '@induction/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactElement } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { LoginPortrait } from '../avatar/LoginPortrait';
import { Button, ErrorNote, Loading, Textarea, formatDate } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useLogout } from '../lib/auth';

export function CompletePage(): ReactElement {
  const queryClient = useQueryClient();
  const logout = useLogout();
  const summary = useQuery({
    queryKey: ['summary'],
    queryFn: () => api.get<SummaryDto>('/summary'),
  });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (summary.isLoading) return <Loading what="Loading your summary" />;
  if (summary.isError || !summary.data) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <ErrorNote>{errorMessage(summary.error)}</ErrorNote>
      </div>
    );
  }
  const data = summary.data;
  if (data.status !== 'COMPLETED') return <Navigate to="/welcome" replace />;

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post('/feedback', { rating, comment });
      await queryClient.invalidateQueries({ queryKey: ['summary'] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-900 via-blue-900 to-slate-900 text-white">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
        <Logo induction className="h-6 w-auto" />
        <span className="flex items-center gap-3">
          <BackToPanel />
          <Button
            variant="ghost"
            small
            className="!text-blue-100 hover:!bg-white/10"
            onClick={() => void logout()}
          >
            Sign out
          </Button>
        </span>
      </header>
      <main className="mx-auto grid max-w-5xl gap-8 px-6 pb-16 lg:grid-cols-[1fr_1.1fr]">
        <section>
          <h1 className="mt-4 text-4xl font-semibold">Congratulations, {data.firstName}!</h1>
          <p className="mt-3 text-blue-100">
            You completed your induction
            {data.completedAt ? ` on ${formatDate(data.completedAt)}` : ''}. Welcome to the team.
          </p>
          <div className="relative mt-6 h-[26rem] sm:h-[32rem]">
            <div className="absolute bottom-0 left-1/2 h-[55%] w-[80%] -translate-x-1/2 rounded-full bg-brand-cyan/20 blur-3xl" />
            <LoginPortrait className="absolute inset-0 h-full w-full drop-shadow-2xl [mask-image:linear-gradient(to_bottom,black_82%,transparent)]" />
          </div>
        </section>

        <section className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <Stat
              label="Modules completed"
              value={`${data.modulesCompleted} / ${data.totalModules}`}
            />
            <Stat
              label="Right first time"
              value={`${data.firstAttemptCorrect} / ${data.questionsAnswered}`}
            />
            <Stat label="Quiz score" value={`${data.scorePercent}%`} />
          </div>

          <div className="rounded-2xl bg-white p-5 text-slate-900">
            <h2 className="text-lg font-semibold">How was your induction?</h2>
            {data.feedback ? (
              <div className="mt-2 text-sm text-slate-700">
                <p
                  className="text-2xl text-amber-500"
                  aria-label={`${data.feedback.rating} out of 5`}
                >
                  {'★'.repeat(data.feedback.rating)}
                  <span className="text-slate-300">{'★'.repeat(5 - data.feedback.rating)}</span>
                </p>
                {data.feedback.comment && <p className="mt-2">“{data.feedback.comment}”</p>}
                <p className="mt-2 text-emerald-700">Thank you, your feedback has been recorded.</p>
              </div>
            ) : (
              <>
                <div className="mt-3 flex gap-1" role="radiogroup" aria-label="Rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={rating === n}
                      aria-label={`${n} star${n > 1 ? 's' : ''}`}
                      onClick={() => setRating(n)}
                      className={`text-4xl leading-none transition-transform hover:scale-110 ${n <= rating ? 'text-amber-500' : 'text-slate-300'}`}
                    >
                      ★
                    </button>
                  ))}
                </div>
                <Textarea
                  className="mt-3"
                  value={comment}
                  maxLength={1000}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Anything we could do better? (optional)"
                />
                <div className="mt-3 space-y-3">
                  <ErrorNote>{error}</ErrorNote>
                  <Button
                    variant="primary"
                    disabled={rating === 0 || busy}
                    onClick={() => void send()}
                  >
                    {busy ? 'Sending…' : 'Send feedback'}
                  </Button>
                </div>
              </>
            )}
          </div>

          <Link
            to="/induction?from=start"
            className="inline-block text-sm text-blue-100 underline hover:text-white"
          >
            Watch your induction again
          </Link>
        </section>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <div className="rounded-2xl bg-white/10 p-4 backdrop-blur">
      <p className="text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-blue-100">{label}</p>
    </div>
  );
}
