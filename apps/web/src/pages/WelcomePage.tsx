import type { InductionDto } from '@induction/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../avatar/Avatar';
import { Logo } from '../components/Logo';
import { BackToPanel } from '../components/BackToPanel';
import { ErrorNote, Loading } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useLogout } from '../lib/auth';
import { sfx } from '../speech/sfx';

export function WelcomePage(): ReactElement {
  const navigate = useNavigate();
  const logout = useLogout();
  const induction = useQuery({
    queryKey: ['induction'],
    queryFn: () => api.get<InductionDto>('/induction'),
  });
  const [wave, setWave] = useState(1);

  useEffect(() => {
    const timer = window.setInterval(() => setWave((n) => n + 1), 9000);
    return () => window.clearInterval(timer);
  }, []);

  if (induction.isLoading) return <Loading what="Loading your induction" />;
  if (induction.isError || !induction.data) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <ErrorNote>{errorMessage(induction.error)}</ErrorNote>
      </div>
    );
  }

  const { firstName, modules, position, access } = induction.data;
  const host = modules[0]?.avatar;
  const finished = position.status === 'COMPLETED';
  // Started, every published module done, but not finished: a module is still being prepared
  // (for example back in draft for review). There is no step to resume, so the player would
  // send them straight back here; offer a replay of what they finished instead.
  const caughtUp =
    !finished &&
    position.status === 'IN_PROGRESS' &&
    !position.currentModuleId &&
    modules.some((m) => m.progress === 'COMPLETED');
  const start = () => {
    sfx.click();
    navigate(finished || caughtUp ? '/induction?from=start' : '/induction');
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-brand-900 via-blue-900 to-slate-900 text-white">
      <header className="flex items-center justify-between px-6 py-5 lg:px-12">
        <Logo induction className="h-6 w-auto" />
        <span className="flex items-center gap-3">
          <BackToPanel />
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white shadow hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Sign out
          </button>
        </span>
      </header>

      <main className="grid flex-1 items-center gap-8 px-6 pb-10 lg:grid-cols-2 lg:px-12">
        <section className="mx-auto w-full max-w-xl">
          <h1 className="text-4xl font-semibold leading-tight lg:text-6xl">
            {finished
              ? `Well done, ${firstName}!`
              : position.status === 'IN_PROGRESS'
                ? `Welcome back, ${firstName}!`
                : `Welcome, ${firstName}!`}
          </h1>
          <p className="mt-5 text-lg text-blue-100 lg:text-xl">
            {finished
              ? 'You have completed your induction. Watch it again whenever you like, or open your summary to see how you did.'
              : caughtUp
                ? "You have finished every module that is available right now. The rest of your induction will open here as soon as it is ready; until then you can replay any module you've done."
                : 'Our presenters will walk you through the company, one short module at a time. Your place is saved, so you can stop and pick up later.'}
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={start}
              disabled={!access.induction}
              className="group rounded-2xl bg-white p-5 text-left text-brand-900 shadow-lg transition hover:-translate-y-0.5 hover:bg-blue-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:bg-white"
            >
              <span className="text-2xl" aria-hidden>
                🎬
              </span>
              <span className="mt-2 block text-lg font-semibold">Attend induction session</span>
              <span className="mt-1 block text-sm text-slate-600">
                {!access.induction
                  ? 'Not open on your account at the moment. Please contact HR.'
                  : finished
                    ? 'You have finished: watch it again from the start'
                    : caughtUp
                      ? 'All caught up: replay your modules'
                      : position.status === 'IN_PROGRESS'
                        ? 'Resume where you left off'
                        : 'Meet our presenters, module by module'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                sfx.click();
                navigate('/policy-chat');
              }}
              disabled={!access.policyChat}
              className="group rounded-2xl border border-white/30 bg-white/10 p-5 text-left text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-white/20 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:bg-white/10"
            >
              <span className="text-2xl" aria-hidden>
                💬
              </span>
              <span className="mt-2 block text-lg font-semibold">Interact with Policy Chatbot</span>
              <span className="mt-1 block text-sm text-blue-100">
                {access.policyChat
                  ? 'Ask questions about leave, conduct and other policies'
                  : 'Not available on your account. Please contact HR.'}
              </span>
            </button>
          </div>
          {finished && (
            <button
              type="button"
              onClick={() => {
                sfx.click();
                navigate('/complete');
              }}
              className="mt-5 text-sm text-blue-100 underline hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              View your summary
            </button>
          )}
        </section>

        {host && (
          <section className="h-[45vh] lg:h-[78vh]">
            <Avatar
              avatar={host}
              emotion="CHEERFUL"
              gesture={{ name: 'WAVE', nonce: wave }}
              className="h-full w-full"
            />
          </section>
        )}
      </main>
    </div>
  );
}
