import { Logo } from '../components/Logo';
import { BackToPanel } from '../components/BackToPanel';
import type { CertificateDto, SummaryDto } from '@induction/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactElement } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Avatar } from '../avatar/Avatar';
import { Button, ErrorNote, Loading, Textarea, formatDate } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useLogout } from '../lib/auth';

const HOST = {
  name: 'Maya',
  energy: 1.1,
  themeColor: '#2563EB',
  appearance: {
    skin: '#C68B5E',
    hair: '#2B1B12',
    figure: 'feminine' as const,
    build: 'regular' as const,
    top: 'jacket' as const,
    bottom: 'skirt' as const,
    pants: '#1F2A44',
    shoes: '#3B2B25',
    hairStyle: 'long' as const,
    outfit: '#2563EB',
    shirt: '#FFFFFF',
    glasses: false,
    beard: false,
    earrings: true,
  },
};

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
  const [clap, setClap] = useState(1);
  const certificate = useQuery({
    queryKey: ['certificate'],
    queryFn: () => api.get<{ certificate: CertificateDto | null }>('/certificate'),
    enabled: summary.data?.status === 'COMPLETED',
  });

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
      setClap((n) => n + 1);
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
          <div className="mt-4 h-80">
            <Avatar
              avatar={HOST}
              emotion="EXCITED"
              gesture={{ name: 'APPLAUD', nonce: clap }}
              className="h-full w-full"
            />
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

          {certificate.data?.certificate && (
            <Certificate certificate={certificate.data.certificate} />
          )}

          <Link
            to="/welcome"
            className="inline-block text-sm text-blue-100 underline hover:text-white"
          >
            Back to your modules (you can replay any of them)
          </Link>
        </section>
      </main>
    </div>
  );
}

/** Issued by the finalize agent only when the session evidence is valid (blueprint SP5). */
function Certificate({ certificate }: { certificate: CertificateDto }): ReactElement {
  return (
    <div className="certificate rounded-2xl border-4 border-double border-amber-400 bg-white p-6 text-slate-900">
      <p className="text-xs font-semibold uppercase tracking-widest text-amber-600">
        Certificate of completion
      </p>
      <h2 className="mt-2 text-2xl font-semibold">{certificate.name}</h2>
      <p className="mt-1 text-sm text-slate-600">
        completed the LevelShift induction on {formatDate(certificate.issuedAt)}.
      </p>
      <ul className="mt-3 space-y-0.5 text-xs text-slate-600">
        {certificate.modules.map((m, i) => (
          // Titles need not be unique; the list never reorders.
          <li key={`${i}-${m.manifestHash}`}>
            {m.title} <span className="text-slate-400">v{m.version}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 font-mono text-[11px] text-slate-500">
        Serial {certificate.serial} · evidence {certificate.evidenceDigest.slice(0, 16)}
      </p>
      <Button small className="mt-3 print:hidden" onClick={() => window.print()}>
        Print or save as PDF
      </Button>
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
