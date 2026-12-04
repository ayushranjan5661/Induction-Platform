import { askConfirm } from '../components/dialogs';
import {
  AGENT_IDS,
  AGENT_INFO,
  RUN_OUTCOMES,
  type AgentControlDto,
  type AgentId,
  type AgentRunDto,
  type AgentRunsDto,
  type LearnerContextDto,
  type RunOutcome,
} from '@induction/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState, type ReactElement } from 'react';
import {
  Button,
  Card,
  EligibilityBadge,
  ErrorNote,
  Input,
  Loading,
  PageHeader,
  Pill,
  REASON_LABEL,
  Select,
  Table,
  formatDateTime,
  pretty,
} from '../components/ui';
import { api, errorMessage, toQuery } from '../lib/api';
import { exportToExcel } from '../lib/export';
import { ExperiencePanel, GovernancePanel, HandoverPanel, InsightsPanel } from './AgentPanels';
import { useAvatarName } from './shared';

const PAGE_SIZE = 25;

const OUTCOME_STYLE: Record<RunOutcome, string> = {
  SUCCESS: 'bg-emerald-100 text-emerald-800',
  SKIPPED: 'bg-slate-100 text-slate-700',
  BLOCKED: 'bg-amber-100 text-amber-800',
  FAILURE: 'bg-red-100 text-red-800',
};

const HITL_TEXT = [
  'None',
  'Tier 1: notify',
  'Tier 2: approve before commit',
  'Tier 3: human performs',
];

const TABS = [
  { id: 'overview', label: 'Controls & telemetry' },
  { id: 'onboarding', label: 'SP1 Onboarding' },
  { id: 'experience', label: 'SP2 Experience' },
  { id: 'governance', label: 'SP3 Governance' },
  { id: 'handover', label: 'SP5 Handover' },
  { id: 'insights', label: 'Insights' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const formatTime = (iso: string): string => formatDateTime(iso, { seconds: true });

const OutcomeBadge = ({ outcome }: { outcome: RunOutcome }): ReactElement => (
  <Pill tone={OUTCOME_STYLE[outcome]}>{pretty(outcome)}</Pill>
);

/** The blueprint's agents: controls (kill switch, rate breaker), learner contexts and telemetry. */
export function AgentsPage(): ReactElement {
  const [tab, setTab] = useState<TabId>('overview');
  return (
    <>
      <PageHeader
        title="Agents"
        subtitle="The orchestrator and the five subprocess agents: controls, onboarding, experience drafting, governance, handover and continuous improvement."
      />
      <div role="tablist" className="mb-6 flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'overview' && (
        <div className="space-y-8">
          <ControlsSection />
          <RunsSection />
        </div>
      )}
      {tab === 'onboarding' && <ContextsSection />}
      {tab === 'experience' && <ExperiencePanel />}
      {tab === 'governance' && <GovernancePanel />}
      {tab === 'handover' && <HandoverPanel />}
      {tab === 'insights' && <InsightsPanel />}
    </>
  );
}

function ControlsSection(): ReactElement {
  const queryClient = useQueryClient();
  const controls = useQuery({
    queryKey: ['agents', 'controls'],
    queryFn: () => api.get<AgentControlDto[]>('/agents/controls'),
  });
  const [limits, setLimits] = useState<Partial<Record<AgentId, string>>>({});
  const [error, setError] = useState('');

  const save = async (c: AgentControlDto, patch: Partial<Pick<AgentControlDto, 'enabled'>>) => {
    setError('');
    const raw = limits[c.agentId];
    const maxRunsPerMinute = raw === undefined ? c.maxRunsPerMinute : Number(raw);
    if (!Number.isInteger(maxRunsPerMinute) || maxRunsPerMinute < 1) {
      return setError('Runs per minute must be a whole number of at least 1.');
    }
    if (
      patch.enabled === false &&
      c.agentId === 'orchestrator' &&
      !(await askConfirm('Every agent stops until it is switched on again.', {
        title: 'Switch off the orchestrator?',
        confirmLabel: 'Switch off',
        danger: true,
      }))
    ) {
      return;
    }
    try {
      await api.put(`/agents/controls/${c.agentId}`, {
        enabled: patch.enabled ?? c.enabled,
        maxRunsPerMinute,
      });
      setLimits((l) => ({ ...l, [c.agentId]: undefined }));
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (controls.isLoading) return <Loading />;
  if (controls.isError || !controls.data)
    return <ErrorNote>{errorMessage(controls.error)}</ErrorNote>;

  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-slate-900">Controls</h2>
      <ErrorNote>{error}</ErrorNote>
      <Table
        head={['Agent', 'Human in the loop', 'Kill switch', 'Rate breaker', 'Last 24 hours', '']}
      >
        {controls.data.map((c) => (
          <tr key={c.agentId}>
            <td>
              <span className="font-medium text-slate-900">{c.name}</span>
              <span className="block text-xs text-slate-500">{c.process}</span>
            </td>
            <td className="text-xs text-slate-600">{HITL_TEXT[c.hitlTier] ?? '–'}</td>
            <td>
              <Button
                small
                variant={c.enabled ? 'secondary' : 'danger'}
                aria-pressed={c.enabled}
                onClick={() => void save(c, { enabled: !c.enabled })}
              >
                {c.enabled ? 'On' : 'Off'}
              </Button>
            </td>
            <td>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <Input
                  type="number"
                  min={1}
                  max={10000}
                  className="w-20"
                  value={limits[c.agentId] ?? String(c.maxRunsPerMinute)}
                  onChange={(e) => setLimits((l) => ({ ...l, [c.agentId]: e.target.value }))}
                  aria-label={`Runs per minute for ${c.name}`}
                />
                per minute
              </label>
            </td>
            <td className="whitespace-nowrap text-xs">
              {RUN_OUTCOMES.map((o) => (
                <span key={o} className="mr-2">
                  {pretty(o)} {c.last24h[o]}
                </span>
              ))}
            </td>
            <td className="text-right">
              {limits[c.agentId] !== undefined && (
                <Button small variant="primary" onClick={() => void save(c, {})}>
                  Save
                </Button>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function ContextsSection(): ReactElement {
  const queryClient = useQueryClient();
  const contexts = useQuery({
    queryKey: ['agents', 'contexts'],
    queryFn: () => api.get<LearnerContextDto[]>('/agents/contexts'),
  });
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['agents'] });
  const runAll = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const tally = await api.post<Record<RunOutcome, number>>('/agents/onboarding');
      setMessage(
        `Done: ${tally.SUCCESS} updated, ${tally.SKIPPED} unchanged, ${tally.FAILURE} failed, ${tally.BLOCKED} blocked.`,
      );
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const runOne = async (userId: string) => {
    setError('');
    try {
      await api.post(`/agents/onboarding/${userId}`);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  const avatarName = useAvatarName();

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">SP1 learner contexts</h2>
        <Button disabled={busy} onClick={() => void runAll()}>
          {busy ? 'Running…' : 'Re-evaluate every candidate'}
        </Button>
      </div>
      <p className="mb-2 text-sm text-slate-600">
        Inviting a candidate raises an enrollment event. The onboarding agent normalizes the record,
        decides eligibility, selects the modules and routes each topic to a presenter. Replaying the
        same event with unchanged input changes nothing.
      </p>
      {message && <p className="mb-2 text-sm text-emerald-700">{message}</p>}
      <ErrorNote>{error}</ErrorNote>
      {contexts.isLoading ? (
        <Loading />
      ) : contexts.isError || !contexts.data ? (
        <ErrorNote>{errorMessage(contexts.error)}</ErrorNote>
      ) : (
        <Table
          head={['Candidate', 'Eligibility', 'Reasons', 'Business unit', 'Modules', 'Updated', '']}
        >
          {contexts.data.length === 0 && (
            <tr>
              <td colSpan={7} className="py-6 text-center text-slate-500">
                No learner contexts yet. Invite a candidate or re-evaluate every candidate.
              </td>
            </tr>
          )}
          {contexts.data.map((c) => (
            <Fragment key={c.userId}>
              <tr>
                <td>
                  <span className="font-medium text-slate-900">{c.name}</span>
                  <span className="block text-xs text-slate-500">{c.employeeId || '–'}</span>
                </td>
                <td>
                  <EligibilityBadge eligibility={c.eligibility} reasons={c.reasons} />
                </td>
                <td className="text-xs text-slate-600">
                  {c.reasons.map((r) => REASON_LABEL[r] ?? r).join('; ') || '–'}
                </td>
                <td>{c.businessUnit ?? '–'}</td>
                <td>{c.moduleIds.length}</td>
                <td className="whitespace-nowrap text-xs text-slate-600">
                  {formatTime(c.updatedAt)}
                </td>
                <td className="whitespace-nowrap text-right">
                  {c.routes.length > 0 && (
                    <Button
                      small
                      variant="ghost"
                      aria-expanded={open === c.userId}
                      onClick={() => setOpen(open === c.userId ? null : c.userId)}
                    >
                      Routing
                    </Button>
                  )}{' '}
                  <Button small onClick={() => void runOne(c.userId)}>
                    Re-run
                  </Button>
                </td>
              </tr>
              {open === c.userId && (
                <tr>
                  <td colSpan={7} className="bg-slate-50">
                    <ul className="grid gap-1 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
                      {c.routes.map((r) => (
                        <li key={`${r.moduleId}:${r.topic}`}>
                          <span className="font-mono">{r.topic || '(intro)'}</span> →{' '}
                          {avatarName(r.avatarId)}{' '}
                          <span className="text-slate-400">
                            ({r.source.replace(/_/g, ' ').toLowerCase()})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </Table>
      )}
    </section>
  );
}

const toSheetRow = (r: AgentRunDto) => ({
  sts_version: r.stsVersion,
  run_id: r.runId,
  process: r.process,
  agent_id: r.agentId,
  platform: r.platform,
  telemetry_class: r.telemetryClass,
  data_classification: r.dataClassification,
  event_type: r.eventType,
  timestamp: r.timestamp,
  duration_ms: r.durationMs,
  outcome: r.outcome,
  hitl_required: r.hitlRequired ? 'yes' : 'no',
  hitl_tier: r.hitlTier ?? '',
  policy_ids: r.policyIds.join(' '),
  error_code: r.errorCode ?? '',
  correlation_id: r.correlationId,
});

function RunsSection(): ReactElement {
  const [agentId, setAgentId] = useState('');
  const [outcome, setOutcome] = useState('');
  const [page, setPage] = useState(1);
  const [exportError, setExportError] = useState('');
  const runs = useQuery({
    queryKey: ['agents', 'runs', agentId, outcome, page],
    queryFn: () =>
      api.get<AgentRunsDto>(
        `/agents/runs${toQuery({ agentId, outcome, page, pageSize: PAGE_SIZE })}`,
      ),
    placeholderData: keepPreviousData,
  });
  const pages = Math.max(1, Math.ceil((runs.data?.total ?? 0) / PAGE_SIZE));

  const exportAll = async () => {
    setExportError('');
    try {
      const all = await api.get<AgentRunsDto>(
        `/agents/runs${toQuery({ agentId, outcome, page: 1, pageSize: 1000 })}`,
      );
      if (all.rows.length === 0) return setExportError('There are no runs to export.');
      await exportToExcel('agent-telemetry', 'STS telemetry', all.rows.map(toSheetRow));
    } catch (err) {
      setExportError(errorMessage(err));
    }
  };

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">Telemetry (STS Core)</h2>
        <div className="flex flex-wrap gap-2">
          <Select
            value={agentId}
            aria-label="Agent"
            onChange={(e) => {
              setAgentId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All agents</option>
            {AGENT_IDS.map((id) => (
              <option key={id} value={id}>
                {AGENT_INFO[id].name}
              </option>
            ))}
          </Select>
          <Select
            value={outcome}
            aria-label="Outcome"
            onChange={(e) => {
              setOutcome(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All outcomes</option>
            {RUN_OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {pretty(o)}
              </option>
            ))}
          </Select>
          <Button onClick={() => void exportAll()}>Export to Excel</Button>
        </div>
      </div>
      <ErrorNote>{exportError}</ErrorNote>
      {runs.isLoading ? (
        <Loading />
      ) : runs.isError || !runs.data ? (
        <ErrorNote>{errorMessage(runs.error)}</ErrorNote>
      ) : (
        <>
          <Table head={['When', 'Agent', 'Event', 'Outcome', 'Duration', 'Policies', 'Details']}>
            {runs.data.rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-500">
                  No runs recorded yet.
                </td>
              </tr>
            )}
            {runs.data.rows.map((r) => (
              <tr key={r.runId}>
                <td className="whitespace-nowrap text-xs text-slate-600">
                  {formatTime(r.timestamp)}
                </td>
                <td className="text-xs">
                  {AGENT_INFO[r.agentId as AgentId]?.name ?? r.agentId}
                  <span className="block font-mono text-slate-400">{r.runId}</span>
                </td>
                <td className="font-mono text-xs">{r.eventType}</td>
                <td>
                  <OutcomeBadge outcome={r.outcome} />
                  {r.errorCode && (
                    <span className="block font-mono text-xs text-red-700">{r.errorCode}</span>
                  )}
                </td>
                <td className="text-xs">{r.durationMs} ms</td>
                <td className="font-mono text-xs text-slate-600">{r.policyIds.join(', ')}</td>
                <td className="max-w-xs text-xs text-slate-600">
                  {Object.entries(r.details)
                    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') || '–' : String(v)}`)
                    .join(' · ')}
                </td>
              </tr>
            ))}
          </Table>
          <Card className="mt-3 flex items-center justify-between p-3 text-sm">
            <span className="text-slate-600">
              {runs.data.total} runs · page {page} of {pages}
            </span>
            <span className="flex gap-2">
              <Button small disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button small disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </span>
          </Card>
        </>
      )}
    </section>
  );
}
