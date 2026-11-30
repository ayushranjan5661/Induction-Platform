import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  evaluateEligibility,
  inputHash,
  normalizeContext,
  routeTopics,
  selectModules,
  upsertDecision,
  type LearnerRecord,
  type PublishedModule,
} from './onboarding.logic';
import { countOutcomes, decideControls, errorCodeOf, safeDetails } from './orchestration.logic';

const on = { enabled: true, maxRunsPerMinute: 10 };

describe('decideControls', () => {
  it('allows a run when every switch is on and the rate is under the limit', () => {
    expect(decideControls({ orchestrator: on, agent: on, runsLastMinute: 9 })).toEqual({
      allowed: true,
    });
  });
  it('blocks every agent when the orchestrator kill switch is off', () => {
    expect(
      decideControls({
        orchestrator: { ...on, enabled: false },
        agent: on,
        runsLastMinute: 0,
      }),
    ).toEqual({ allowed: false, errorCode: 'KILL_SWITCH_GLOBAL' });
  });
  it('blocks one agent with its own kill switch', () => {
    expect(
      decideControls({
        orchestrator: on,
        agent: { ...on, enabled: false },
        runsLastMinute: 0,
      }),
    ).toEqual({ allowed: false, errorCode: 'KILL_SWITCH' });
  });
  it('trips the rate breaker at the limit', () => {
    expect(
      decideControls({
        orchestrator: on,
        agent: on,
        runsLastMinute: 10,
      }),
    ).toEqual({ allowed: false, errorCode: 'RATE_BREAKER' });
  });
});

describe('telemetry helpers', () => {
  it('turns errors into non-identifying codes', () => {
    expect(errorCodeOf(new HttpException('x', 404))).toBe('HTTP_404');
    expect(errorCodeOf(new Error('LEARNER_NOT_FOUND'))).toBe('LEARNER_NOT_FOUND');
    expect(errorCodeOf(new Error('jane@example.com was not found'))).toBe('UNEXPECTED');
  });
  it('keeps codes and counts and drops anything that could identify a person', () => {
    expect(
      safeDetails({
        decision: 'UPDATE',
        modules: 7,
        reasons: ['NO_BUSINESS_UNIT'],
        email: 'jane@example.com',
        firstName: 'Jane',
        note: 'free text with spaces',
        inviteLink: 'abc',
      }),
    ).toEqual({ decision: 'UPDATE', modules: 7, reasons: ['NO_BUSINESS_UNIT'] });
  });
  it('fills in every outcome', () => {
    expect(countOutcomes([{ outcome: 'SUCCESS', count: 2 }])).toEqual({
      SUCCESS: 2,
      FAILURE: 0,
      BLOCKED: 0,
      SKIPPED: 0,
    });
  });
});

const record: LearnerRecord = {
  id: 'u1',
  email: '  Jane.Doe@Example.com ',
  employeeId: ' E100 ',
  firstName: ' Jane ',
  lastName: 'Doe',
  department: 'Not set',
  location: ' Pune  City ',
  role: 'LEARNER',
  isActive: true,
  joiningDate: new Date('2026-12-01T00:00:00Z'),
  businessUnit: { id: 'b1', slug: 'ai-coe', name: 'AI CoE' },
};

describe('normalizeContext', () => {
  it('trims, lower-cases the email and treats placeholders as missing', () => {
    expect(normalizeContext(record)).toEqual({
      userId: 'u1',
      employeeId: 'E100',
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane.doe@example.com',
      department: null,
      location: 'Pune City',
      joiningDate: '2026-12-01',
      businessUnit: { id: 'b1', slug: 'ai-coe', name: 'AI CoE' },
    });
  });
});

describe('evaluateEligibility', () => {
  const context = normalizeContext(record);
  const base = { context, role: 'LEARNER' as const, isActive: true, publishedModules: 7 };
  it('is eligible with a complete record and published content', () => {
    expect(evaluateEligibility(base)).toEqual({ eligibility: 'ELIGIBLE', reasons: [] });
  });
  it('is ineligible when blocked, and that wins over pending reasons', () => {
    expect(evaluateEligibility({ ...base, isActive: false, publishedModules: 0 }).eligibility).toBe(
      'INELIGIBLE',
    );
  });
  it('is ineligible for staff accounts', () => {
    expect(evaluateEligibility({ ...base, role: 'ADMIN' }).reasons).toContain('NOT_A_CANDIDATE');
  });
  it('is pending without an employee id or published content', () => {
    expect(evaluateEligibility({ ...base, context: { ...context, employeeId: null } })).toEqual({
      eligibility: 'PENDING',
      reasons: ['MISSING_EMPLOYEE_ID'],
    });
    expect(evaluateEligibility({ ...base, publishedModules: 0 }).eligibility).toBe('PENDING');
  });
  it('stays eligible without a business unit but reports it', () => {
    expect(evaluateEligibility({ ...base, context: { ...context, businessUnit: null } })).toEqual({
      eligibility: 'ELIGIBLE',
      reasons: ['NO_BUSINESS_UNIT'],
    });
  });
});

const modules: PublishedModule[] = [
  {
    id: 'm6',
    order: 6,
    avatarId: 'bu-host',
    steps: [
      { id: 's1', order: 1, topic: 'intro', avatarId: null },
      { id: 's2', order: 2, topic: 'bu-cloud', avatarId: null },
      { id: 's3', order: 3, topic: 'bu-ai-coe', avatarId: 'step-av' },
      { id: 's4', order: 4, topic: 'bu-ai-coe', avatarId: null },
    ],
  },
  {
    id: 'm2',
    order: 2,
    avatarId: 'founder-a',
    steps: [
      { id: 's5', order: 1, topic: 'vision', avatarId: null },
      { id: 's6', order: 2, topic: 'journey', avatarId: 'founder-b' },
    ],
  },
];

describe('selectModules and routeTopics', () => {
  it('selects published modules in play order', () => {
    expect(selectModules(modules)).toEqual(['m2', 'm6']);
  });
  it('routes unit topics to the representative, then step and module presenters', () => {
    const routes = routeTopics(
      modules,
      [{ slug: 'ai-coe', representativeAvatarId: 'rep-ai' }],
      null,
    );
    expect(routes).toEqual([
      { moduleId: 'm2', topic: 'vision', avatarId: 'founder-a', source: 'MODULE_PRESENTER' },
      { moduleId: 'm2', topic: 'journey', avatarId: 'founder-b', source: 'STEP_PRESENTER' },
      { moduleId: 'm6', topic: 'intro', avatarId: 'bu-host', source: 'MODULE_PRESENTER' },
      { moduleId: 'm6', topic: 'bu-cloud', avatarId: 'bu-host', source: 'MODULE_PRESENTER' },
      { moduleId: 'm6', topic: 'bu-ai-coe', avatarId: 'rep-ai', source: 'UNIT_REPRESENTATIVE' },
    ]);
  });
  it("puts the learner's own unit first among the units", () => {
    const topics = routeTopics(modules, [], 'ai-coe')
      .filter((r) => r.moduleId === 'm6')
      .map((r) => r.topic);
    expect(topics).toEqual(['intro', 'bu-ai-coe', 'bu-cloud']);
  });
});

describe('idempotent upsert', () => {
  it('hashes independently of key order', () => {
    expect(inputHash({ a: 1, b: [1, 2] })).toBe(inputHash({ b: [1, 2], a: 1 }));
    expect(inputHash({ a: 1 })).not.toBe(inputHash({ a: 2 }));
  });
  it('creates, updates on change, and ignores a replay', () => {
    const event = { enrollmentEventId: 'enroll-u1', inputHash: 'h1' };
    expect(upsertDecision(null, event)).toBe('CREATE');
    expect(upsertDecision(event, event)).toBe('UNCHANGED');
    expect(upsertDecision(event, { ...event, inputHash: 'h2' })).toBe('UPDATE');
    expect(upsertDecision(event, { ...event, enrollmentEventId: 'enroll-u1b' })).toBe('UPDATE');
  });
});
