import { describe, expect, it } from 'vitest';
import { BUSINESS_UNIT_TOPIC_PREFIX } from '../learner/progress.logic';
import { AVATARS, BUSINESS_UNITS, MODULES } from './seed-content';

describe('default business units', () => {
  const keys = new Set(AVATARS.map((a) => a.key));
  const unitsModule = MODULES.find((m) => m.slug === 'business-units');

  it('gives every unit a representative who is a default presenter', () => {
    for (const unit of BUSINESS_UNITS) expect(keys.has(unit.rep)).toBe(true);
    expect(new Set(BUSINESS_UNITS.map((u) => u.rep)).size).toBe(BUSINESS_UNITS.length);
  });

  it("has one step per unit, presented by that unit's representative", () => {
    for (const unit of BUSINESS_UNITS) {
      const steps = (unitsModule?.steps ?? []).filter(
        (s) => s.type === 'VIDEO' && s.topic === `${BUSINESS_UNIT_TOPIC_PREFIX}${unit.slug}`,
      );
      expect(steps).toHaveLength(1);
      expect(steps[0]?.type === 'VIDEO' && steps[0].avatar).toBe(unit.rep);
    }
  });

  it('presents AI COE by Gana', () => {
    const unit = BUSINESS_UNITS.find((u) => u.name === 'AI COE');
    expect(AVATARS.find((a) => a.key === unit?.rep)?.name).toBe('Gana');
  });

  it('keeps presenter names unique', () => {
    expect(new Set(AVATARS.map((a) => a.name)).size).toBe(AVATARS.length);
  });
});
