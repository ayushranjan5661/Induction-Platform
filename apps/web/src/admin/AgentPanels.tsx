/** Agents page panels for SP2 (experience), SP3 (governance), SP5 (handover) and insights. */
import { askText } from '../components/dialogs';
import {
  AGENT_INFO,
  type AgentId,
  type ExperienceDraftDto,
  type GovernanceDto,
  type HandoverDto,
  type HandoverStatus,
  type InsightsDto,
  type RiskLevel,
  type ValidationFindingDto,
  type ValidationReportDto,
} from '@induction/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState, type ReactElement } from 'react';
import {
  Button,
  Card,
  ErrorNote,
  Field,
  Input,
  Loading,
  PageHeader,
  Pill,
  REASON_LABEL,
  Select,
  Table,
  Textarea,
  formatDateTime,
  pretty,
} from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useMe } from '../lib/auth';
import { useAdminModules, useAvatarName, useAvatars } from './shared';

const RISK_TONE: Record<RiskLevel, string> = {
  LOW: 'bg-emerald-100 text-emerald-800',
  MEDIUM: 'bg-amber-100 text-amber-800',
  HIGH: 'bg-red-100 text-red-800',
};

const HANDOVER_TONE: Record<HandoverStatus, string> = {
  READY: 'bg-emerald-100 text-emerald-800',
  INCOMPLETE: 'bg-slate-100 text-slate-700',
  EXCEPTION: 'bg-red-100 text-red-800',
};

const when = (iso: string | null) => formatDateTime(iso);

/* ------------------------------------------------------------------ */
/* Remediation package                                                 */
/* ------------------------------------------------------------------ */

function FindingsList({
  findings,
  empty = 'No issues found.',
}: {
  findings: ValidationFindingDto[];
  empty?: string;
}): ReactElement {
  if (findings.length === 0) return <p className="text-sm text-emerald-700">{empty}</p>;
  return (
    <ul className="space-y-1.5 text-sm">
      {findings.map((f, i) => (
        <li key={`${f.code}-${f.stepId ?? ''}-${i}`} className="flex gap-2">
          <Pill
            tone={
              f.severity === 'ERROR' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
            }
          >
            {f.severity === 'ERROR' ? 'Blocking' : 'Warning'}
          </Pill>
          <span>
            <span className="text-xs uppercase tracking-wide text-slate-400">
              {pretty(f.check)}
            </span>{' '}
            <span className="text-slate-800">{f.message}</span>{' '}
            <span className="text-slate-500">Fix: {f.fix}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* SP2: experience                                                     */
/* ------------------------------------------------------------------ */

export function ExperiencePanel(): ReactElement {
  const queryClient = useQueryClient();
  const modules = useAdminModules();
  const avatars = useAvatars();
  const drafts = useQuery({
    queryKey: ['agents', 'drafts'],
    queryFn: () => api.get<ExperienceDraftDto[]>('/agents/experience/drafts'),
  });
  const [validateId, setValidateId] = useState('');
  const report = useQuery({
    queryKey: ['agents', 'validate', validateId],
    queryFn: () => api.get<ValidationReportDto>(`/agents/experience/validate/${validateId}`),
    enabled: validateId !== '',
  });
  const [form, setForm] = useState({
    moduleId: '',
    stepId: '',
    title: '',
    topic: '',
    sourceText: '',
    speakerIds: [] as string[],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const avatarName = useAvatarName('Unknown');
  const mod = modules.data?.find((m) => m.id === form.moduleId);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post('/agents/experience/drafts', { ...form, stepId: form.stepId || null });
      setForm((f) => ({ ...f, sourceText: '' }));
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const decide = async (id: string, action: 'approve' | 'reject') => {
    setDecisionError('');
    const comment =
      action === 'reject'
        ? await askText('Why is this draft rejected? (optional)', {
            title: 'Reject draft',
            confirmLabel: 'Reject',
            multiline: true,
          })
        : '';
    if (comment === null) return;
    try {
      await api.post(`/agents/experience/drafts/${id}/${action}`, { comment });
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'modules'] });
    } catch (err) {
      setDecisionError(errorMessage(err));
    }
  };
  const toggleSpeaker = (id: string) =>
    setForm((f) => ({
      ...f,
      speakerIds: f.speakerIds.includes(id)
        ? f.speakerIds.filter((x) => x !== id)
        : [...f.speakerIds, id].slice(0, 3),
    }));

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Draft a conversation</h2>
        <p className="mb-3 text-sm text-slate-600">
          The experience agent writes a dialogue between up to three presenters (2D characters only)
          from your source text, with an emotion, gesture and action per line. Instructions hidden
          in the source text are refused. Every draft is validated and waits for a person to approve
          it before it touches the content.
        </p>
        <Card className="grid gap-4 md:grid-cols-2">
          <Field label="Module">
            <Select
              value={form.moduleId}
              onChange={(e) => setForm({ ...form, moduleId: e.target.value, stepId: '' })}
            >
              <option value="">Choose a module</option>
              {modules.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.order}. {m.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Replace the script of">
            <Select
              value={form.stepId}
              disabled={!mod}
              onChange={(e) => setForm({ ...form, stepId: e.target.value })}
            >
              <option value="">A new step at the end of the module</option>
              {mod?.steps
                .filter((s) => s.type === 'VIDEO' || s.type === 'TRANSITION')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    Step {s.order}: {s.title || s.topic || pretty(s.type)}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Step title">
            <Input
              value={form.title}
              maxLength={200}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </Field>
          <Field label="Topic">
            <Input
              value={form.topic}
              maxLength={80}
              onChange={(e) => setForm({ ...form, topic: e.target.value })}
            />
          </Field>
          <div className="md:col-span-2">
            <p className="mb-1 text-sm font-medium text-slate-700">
              Presenters taking part (up to three, first one opens)
            </p>
            <div className="flex flex-wrap gap-2">
              {avatars.data?.map((a) => {
                const on = form.speakerIds.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleSpeaker(a.id)}
                    className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                  >
                    {on ? `${form.speakerIds.indexOf(a.id) + 1}. ` : ''}
                    {a.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="md:col-span-2">
            <Field label="Source text">
              <Textarea
                className="min-h-32"
                value={form.sourceText}
                maxLength={12000}
                onChange={(e) => setForm({ ...form, sourceText: e.target.value })}
                placeholder="Paste the approved notes this conversation should explain."
              />
            </Field>
          </div>
          <div className="flex items-center gap-3 md:col-span-2">
            <Button
              variant="primary"
              disabled={
                busy ||
                !form.moduleId ||
                !form.title.trim() ||
                form.sourceText.trim().length < 20 ||
                form.speakerIds.length === 0
              }
              onClick={() => void create()}
            >
              {busy ? 'Drafting…' : 'Draft conversation'}
            </Button>
            <ErrorNote>{error}</ErrorNote>
          </div>
        </Card>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold text-slate-900">
          Policy &amp; Safety gate (drafts awaiting a person)
        </h2>
        <ErrorNote>{decisionError}</ErrorNote>
        {drafts.isLoading ? (
          <Loading />
        ) : drafts.isError || !drafts.data ? (
          <ErrorNote>{errorMessage(drafts.error)}</ErrorNote>
        ) : drafts.data.length === 0 ? (
          <p className="text-sm text-slate-500">No drafts yet.</p>
        ) : (
          <div className="space-y-3">
            {drafts.data.map((d) => (
              <Card key={d.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{d.title}</p>
                    <p className="text-xs text-slate-500">
                      {d.moduleTitle} · {d.stepId ? 'replaces a step' : 'new step'} · by{' '}
                      {d.createdBy ?? '–'} · {when(d.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Pill
                      tone={
                        d.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : d.status === 'REJECTED'
                            ? 'bg-slate-100 text-slate-600'
                            : 'bg-amber-100 text-amber-800'
                      }
                    >
                      {pretty(d.status)}
                    </Pill>
                    {d.status === 'PENDING_APPROVAL' && (
                      <>
                        <Button
                          small
                          variant="primary"
                          // The server validates again against the module as it is now, so a
                          // module fixed since drafting can be approved.
                          title={
                            d.validation.passed
                              ? undefined
                              : 'Had blocking issues when drafted; approving checks again'
                          }
                          onClick={() => void decide(d.id, 'approve')}
                        >
                          Approve into content
                        </Button>
                        <Button small variant="danger" onClick={() => void decide(d.id, 'reject')}>
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <ol className="mt-3 space-y-1 text-sm">
                  {d.segments.map((s, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="w-28 shrink-0 font-medium text-slate-700">
                        {s.speakerId ? avatarName(s.speakerId) : 'Presenter'}
                      </span>
                      <span className="text-slate-800">{s.text}</span>
                      <span className="shrink-0 text-xs text-slate-400">
                        {pretty(s.emotion)}
                        {s.gesture !== 'NONE' ? ` · ${pretty(s.gesture)}` : ''}
                        {s.action && s.action !== 'NONE' ? ` · ${pretty(s.action)}` : ''}
                      </span>
                    </li>
                  ))}
                </ol>
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                    Validation ({d.validation.errors} blocking, {d.validation.warnings} warnings)
                  </p>
                  <FindingsList findings={d.validation.findings} />
                </div>
                {d.comment && <p className="mt-2 text-xs text-slate-500">Comment: {d.comment}</p>}
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Validation suite</h2>
        <p className="mb-2 text-sm text-slate-600">
          Confidentiality, claim evidence, checkpoint schema and engagement, referential integrity,
          voice guidance and AI safety. A module with blocking issues cannot be sent for review.
        </p>
        <Select
          className="mb-3 max-w-md"
          value={validateId}
          onChange={(e) => setValidateId(e.target.value)}
          aria-label="Module to validate"
        >
          <option value="">Choose a module to validate</option>
          {modules.data?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.order}. {m.title}
            </option>
          ))}
        </Select>
        {validateId &&
          (report.isLoading ? (
            <Loading />
          ) : report.isError || !report.data ? (
            <ErrorNote>{errorMessage(report.error)}</ErrorNote>
          ) : (
            <Card>
              <p className="mb-2 text-sm font-medium">
                {report.data.passed ? 'Passes' : 'Blocked'}: {report.data.errors} blocking,{' '}
                {report.data.warnings} warnings
              </p>
              <FindingsList findings={report.data.findings} />
            </Card>
          ))}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* SP3: governance                                                     */
/* ------------------------------------------------------------------ */

export function GovernancePanel(): ReactElement {
  const queryClient = useQueryClient();
  const me = useMe();
  /** The second-person rule: whoever approved a HIGH-risk version cannot verify it. */
  const approvedByMe = (approvedById: string | null) => !!me.data && approvedById === me.data.id;
  const data = useQuery({
    queryKey: ['agents', 'governance'],
    queryFn: () => api.get<GovernanceDto>('/agents/governance'),
  });
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');

  const verify = async (id: string) => {
    setError('');
    try {
      await api.post(`/agents/governance/reviews/${id}/verify`);
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (data.isLoading) return <Loading />;
  if (data.isError || !data.data) return <ErrorNote>{errorMessage(data.error)}</ErrorNote>;

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Governance reviews</h2>
        <p className="mb-2 text-sm text-slate-600">
          Approving a module runs the policy checks, classifies risk and decides. Rejected modules
          go back to draft. High-risk modules (policies, compliance, anything touching
          confidentiality) need an independent verifier, someone other than the approver, before
          they can be published.
        </p>
        <ErrorNote>{error}</ErrorNote>
        <Table head={['Module', 'Version', 'Risk', 'Decision', 'Approved by', 'Verifier', '']}>
          {data.data.reviews.length === 0 && (
            <tr>
              <td colSpan={7} className="py-6 text-center text-slate-500">
                No reviews yet. They appear when a module is approved.
              </td>
            </tr>
          )}
          {data.data.reviews.map((r) => (
            <Fragment key={r.id}>
              <tr>
                <td className="font-medium text-slate-900">{r.moduleTitle}</td>
                <td>v{r.version}</td>
                <td>
                  <Pill tone={RISK_TONE[r.risk]}>{pretty(r.risk)}</Pill>
                </td>
                <td className="text-xs">{pretty(r.decision)}</td>
                <td className="text-xs">
                  {r.approvedBy ?? '–'}
                  <span className="block text-slate-400">{when(r.createdAt)}</span>
                </td>
                <td className="text-xs">
                  {r.verifiedBy ??
                    (r.awaitingVerification ? (
                      <span className="text-amber-700">Waiting</span>
                    ) : (
                      'Not needed'
                    ))}
                </td>
                <td className="whitespace-nowrap text-right">
                  <Button
                    small
                    variant="ghost"
                    aria-expanded={open === r.id}
                    onClick={() => setOpen(open === r.id ? null : r.id)}
                  >
                    Remediation ({r.remediation.length})
                  </Button>{' '}
                  {r.awaitingVerification && (
                    <Button
                      small
                      variant="primary"
                      disabled={approvedByMe(r.approvedById)}
                      title={
                        approvedByMe(r.approvedById)
                          ? 'You approved this version; another person must verify it'
                          : undefined
                      }
                      onClick={() => void verify(r.id)}
                    >
                      Verify
                    </Button>
                  )}
                </td>
              </tr>
              {open === r.id && (
                <tr>
                  <td colSpan={7} className="bg-slate-50">
                    <FindingsList findings={r.remediation} />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </Table>
      </section>

      <section>
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Version registry</h2>
        <p className="mb-2 text-sm text-slate-600">
          Every published version with the SHA-256 of its manifest (the module and steps exactly as
          approved). Entries can be added but never changed or removed. Learners are only ever shown
          a version that is in this registry.
        </p>
        <Table head={['Module', 'Version', 'Risk', 'Decision', 'Manifest hash', 'Published']}>
          {data.data.registry.map((v) => (
            <tr key={v.id}>
              <td className="font-medium text-slate-900">{v.moduleTitle}</td>
              <td>v{v.version}</td>
              <td>
                <Pill tone={RISK_TONE[v.risk]}>{pretty(v.risk)}</Pill>
              </td>
              <td className="text-xs">{pretty(v.decision)}</td>
              <td className="font-mono text-xs text-slate-600" title={v.manifestHash}>
                {v.manifestHash.slice(0, 16)}…
              </td>
              <td className="text-xs">
                {v.baseline ? 'Baseline' : (v.publishedBy ?? '–')}
                <span className="block text-slate-400">{when(v.publishedAt)}</span>
              </td>
            </tr>
          ))}
        </Table>
      </section>
    </div>
  );
}

/** Legal reviewers reach governance from their own menu. */
export function GovernancePage(): ReactElement {
  return (
    <>
      <PageHeader
        title="Governance"
        subtitle="Risk, decisions, independent verification and the version registry (SP3)."
      />
      <GovernancePanel />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* SP5: handover                                                       */
/* ------------------------------------------------------------------ */

export function HandoverPanel(): ReactElement {
  const queryClient = useQueryClient();
  const rows = useQuery({
    queryKey: ['agents', 'handovers'],
    queryFn: () => api.get<HandoverDto[]>('/agents/handovers'),
  });
  const [error, setError] = useState('');
  const rerun = async (userId: string) => {
    setError('');
    try {
      await api.post(`/agents/finalize/${userId}`);
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  if (rows.isLoading) return <Loading />;
  if (rows.isError || !rows.data) return <ErrorNote>{errorMessage(rows.error)}</ErrorNote>;
  const exceptions = rows.data.filter((r) => r.status === 'EXCEPTION');

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        When a candidate finishes, the finalize agent checks completion from the last checkpoint,
        locks their eligibility and classifies the session evidence. Only invalid evidence is
        escalated as an exception (people are notified here); incomplete evidence is recorded
        but not escalated.
      </p>
      {exceptions.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {exceptions.length} exception(s) need attention:{' '}
          {exceptions.map((e) => e.name).join(', ')}.
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
      <Table head={['Candidate', 'Handover', 'Evidence', 'Reasons', 'Locked', '']}>
        {rows.data.length === 0 && (
          <tr>
            <td colSpan={6} className="py-6 text-center text-slate-500">
              No finished inductions yet.
            </td>
          </tr>
        )}
        {rows.data.map((r) => (
          <tr key={r.userId}>
            <td>
              <span className="font-medium text-slate-900">{r.name}</span>
              <span className="block text-xs text-slate-500">{r.employeeId || '–'}</span>
            </td>
            <td>
              <Pill tone={HANDOVER_TONE[r.status]}>{pretty(r.status)}</Pill>
              <span className="block text-xs text-slate-500">{pretty(r.integrity)}</span>
            </td>
            <td className="text-xs">{r.evidenceCount} steps</td>
            <td className="max-w-xs text-xs text-slate-600">
              {r.reasons.map((x) => REASON_LABEL[x] ?? x).join('; ') || '–'}
            </td>
            <td className="text-xs">{when(r.lockedAt)}</td>
            <td className="text-right">
              <Button small onClick={() => void rerun(r.userId)}>
                Re-check
              </Button>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Continuous improvement                                              */
/* ------------------------------------------------------------------ */

export function InsightsPanel(): ReactElement {
  const data = useQuery({
    queryKey: ['agents', 'insights'],
    queryFn: () => api.get<InsightsDto>('/agents/insights'),
  });
  if (data.isLoading) return <Loading />;
  if (data.isError || !data.data) return <ErrorNote>{errorMessage(data.error)}</ErrorNote>;
  const d = data.data;
  return (
    <div className="space-y-8">
      <div className="grid gap-3 sm:grid-cols-3">
        {(['READY', 'INCOMPLETE', 'EXCEPTION'] as const).map((s) => (
          <Card key={s}>
            <p className="text-sm text-slate-500">Handover {pretty(s).toLowerCase()}</p>
            <p className="text-2xl font-semibold text-slate-900">{d.handover[s]}</p>
          </Card>
        ))}
      </div>
      {d.drift.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          Drift monitor: {d.drift.map((m) => `${m.title} v${m.version}`).join(', ')} no longer match
          the registered manifest. Learners cannot open these until they are re-approved.
        </div>
      )}
      <section>
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Drop-off and pace by module</h2>
        <Table
          head={['Module', 'Candidates here now', 'Stalled (3+ days)', 'Average time per step']}
        >
          {d.dropOff.map((m) => {
            const pace = d.stepLatency.find((x) => x.moduleId === m.moduleId);
            return (
              <tr key={m.moduleId}>
                <td className="font-medium text-slate-900">{m.title}</td>
                <td>{m.inProgress}</td>
                <td className={m.stalled > 0 ? 'text-amber-700' : ''}>{m.stalled}</td>
                <td className="text-xs">
                  {pace?.avgSeconds != null
                    ? `${pace.avgSeconds} s (${pace.samples} samples)`
                    : 'No data yet'}
                </td>
              </tr>
            );
          })}
        </Table>
      </section>
      <section>
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Agent latency (last 7 days)</h2>
        <Table head={['Agent', 'Runs', 'Average', '95th percentile']}>
          {d.agentLatency.map((a) => (
            <tr key={a.agentId}>
              <td>{AGENT_INFO[a.agentId as AgentId]?.name ?? a.agentId}</td>
              <td>{a.runs}</td>
              <td>{a.runs ? `${a.avgMs} ms` : '–'}</td>
              <td>{a.runs ? `${a.p95Ms} ms` : '–'}</td>
            </tr>
          ))}
        </Table>
      </section>
    </div>
  );
}
