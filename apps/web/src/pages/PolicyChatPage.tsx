import { BackToPanel, useIsStaff } from '../components/BackToPanel';
import type {
  InductionDto,
  PolicyChatRequest,
  PolicyChatResponseDto,
  PolicyChatSourceDto,
  PolicyChatTurn,
} from '@induction/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Avatar } from '../avatar/Avatar';
import { ErrorNote, Loading } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useLogout } from '../lib/auth';
import { sfx } from '../speech/sfx';
import { usePresenter } from '../speech/usePresenter';

interface Message {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  sources?: PolicyChatSourceDto[];
  grounded?: boolean;
}

const SUGGESTIONS = [
  'How do I apply for leave?',
  'What are the working hours?',
  'What does the code of conduct expect from me?',
  'Who do I contact with HR questions?',
];

/** How many earlier turns go with each question, so follow-ups make sense. */
const HISTORY_TURNS = 6;

/** Candidates ask policy questions; answers come only from the published induction content. */
export function PolicyChatPage(): ReactElement {
  const navigate = useNavigate();
  const staff = useIsStaff();
  const logout = useLogout();
  const presenter = usePresenter('FRIENDLY');
  const induction = useQuery({
    queryKey: ['induction'],
    queryFn: () => api.get<InductionDto>('/induction'),
  });
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [readAloud, setReadAloud] = useState(true);
  const nextId = useRef(1);
  const listEnd = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  // The presenter of the first policy module hosts the chat; otherwise the induction's host.
  const modules = induction.data?.modules ?? [];
  const host = (modules.find((m) => m.requiresAcknowledgment) ?? modules[0])?.avatar;

  const { stop } = presenter;
  useEffect(() => stop, [stop]);
  useEffect(() => {
    listEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const ask = useMutation({
    mutationFn: (body: PolicyChatRequest) => api.post<PolicyChatResponseDto>('/policy-chat', body),
    onMutate: () => {
      presenter.stop();
      presenter.gesture('THINK');
    },
    onSuccess: (data) => {
      setMessages((list) => [
        ...list,
        {
          id: nextId.current++,
          role: 'assistant',
          text: data.answer,
          sources: data.sources,
          grounded: data.grounded,
        },
      ]);
      if (readAloud && host) {
        void presenter.present(
          [
            {
              text: data.answer,
              emotion: data.grounded ? 'FRIENDLY' : 'EMPATHETIC',
              gesture: data.grounded ? 'NONE' : 'HAND_ON_HEART',
            },
          ],
          host,
        );
      }
    },
  });

  const send = (text: string) => {
    const question = text.trim();
    if (question.length < 2 || ask.isPending) return;
    sfx.click();
    const history: PolicyChatTurn[] = messages
      .slice(-HISTORY_TURNS)
      .map((m) => ({ role: m.role, text: m.text.slice(0, 2000) }));
    setMessages((list) => [...list, { id: nextId.current++, role: 'user', text: question }]);
    setDraft('');
    ask.mutate({ question, history });
    input.current?.focus();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(draft);
  };

  if (induction.isLoading) return <Loading what="Opening the policy assistant" />;
  // HR switched the chatbot off for this candidate.
  if (induction.data && !induction.data.access.policyChat)
    return <Navigate to="/welcome" replace />;

  const view = presenter.view;
  return (
    <div className="flex h-screen flex-col bg-gradient-to-b from-brand-900 via-blue-900 to-slate-900 text-white">
      <header className="flex items-center justify-between gap-3 px-6 py-4 lg:px-12">
        <div className="flex items-center gap-4">
          {/* Staff go back to their panel instead (Back to panel). */}
          {!staff && (
            <button
              type="button"
              onClick={() => navigate('/welcome')}
              className="rounded-lg border border-white/25 px-3 py-1.5 text-sm font-medium text-blue-100 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              ← Home
            </button>
          )}
          <BackToPanel />
          <span className="hidden text-sm font-semibold uppercase tracking-widest text-blue-200 sm:inline">
            Policy assistant
          </span>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white shadow hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          Sign out
        </button>
      </header>

      <main className="grid min-h-0 flex-1 gap-6 px-4 pb-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:px-12">
        <section className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-white/5 backdrop-blur">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
            {messages.length === 0 && (
              <div className="text-blue-100">
                <h1 className="text-2xl font-semibold text-white lg:text-3xl">
                  Ask about our policies
                </h1>
                <p className="mt-2">
                  I answer from your approved induction material: leave, attendance, conduct,
                  security and more. For anything personal or not covered, HR is happy to help.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => send(s)}
                      className="rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-sm hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex'}>
                <div
                  className={
                    m.role === 'user'
                      ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-white px-4 py-2.5 text-brand-900'
                      : 'max-w-[85%] rounded-2xl rounded-bl-sm bg-white/15 px-4 py-2.5'
                  }
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.sources && m.sources.length > 0 && (
                    <p className="mt-2 text-xs text-blue-200">
                      From:{' '}
                      {m.sources
                        .map((s) =>
                          s.stepTitle ? `${s.moduleTitle} › ${s.stepTitle}` : s.moduleTitle,
                        )
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
            ))}

            {ask.isPending && (
              <div className="flex">
                <div className="rounded-2xl rounded-bl-sm bg-white/15 px-4 py-2.5 text-blue-100">
                  Looking that up…
                </div>
              </div>
            )}
            {ask.isError && <ErrorNote>{errorMessage(ask.error)}</ErrorNote>}
            <div ref={listEnd} />
          </div>

          <form onSubmit={onSubmit} className="border-t border-white/10 p-3 sm:p-4">
            <div className="flex items-end gap-2">
              <label htmlFor="policy-question" className="sr-only">
                Your question
              </label>
              <textarea
                id="policy-question"
                ref={input}
                rows={1}
                maxLength={500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send(draft);
                  }
                }}
                placeholder="Type your question…"
                className="max-h-32 min-h-[2.75rem] flex-1 resize-none rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-white placeholder:text-blue-200/70 focus:border-white/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={ask.isPending || draft.trim().length < 2}
                className="rounded-xl bg-white px-5 py-2.5 font-semibold text-brand-900 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Ask
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-blue-200">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={readAloud}
                  onChange={(e) => {
                    setReadAloud(e.target.checked);
                    if (!e.target.checked) presenter.stop();
                  }}
                />
                Read answers aloud
              </label>
              <span>Answers come from your induction. Always check the official HR policies.</span>
            </div>
          </form>
        </section>

        {host && (
          <section className="hidden min-h-0 lg:block">
            <Avatar
              avatar={host}
              emotion={view.emotion}
              gesture={view.gesture}
              action={view.action}
              speaking={view.voiced}
              mouthCue={view.mouthCue}
              word={view.word}
              className="h-full w-full"
            />
          </section>
        )}
      </main>
    </div>
  );
}
