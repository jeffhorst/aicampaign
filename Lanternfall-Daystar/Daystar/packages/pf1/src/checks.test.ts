import { describe, expect, it } from 'vitest';
import { evaluateCheck, formatReceiptLine } from './checks.js';

describe('PF1e check evaluation and transparent math', () => {
  it('computes check total, applied terms, and opposed unrevealed observer cleanly', () => {
    const res = evaluateCheck({
      id: 'roll-stealth-1',
      actor: 'hero',
      dice: [20],
      faces: [11],
      method: 'manual',
      terms: [
        { label: 'Stealth trained total', value: 5, applied: true, source: 'Rowan sheet' },
        { label: 'Burlap rag', value: 2, applied: true, source: 'Circumstance' },
      ],
      target: 12,
      opposed: {
        actorLabel: 'Unrevealed Observer #1',
        dice: [20],
        faces: [8],
        terms: [{ label: 'Perception', value: 4, applied: true, source: 'Unrevealed Observer #1' }],
      },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.total).toBe(18);
    expect(res.value.target).toBe(12);
    expect(res.value.opposed?.actorLabel).toBe('Unrevealed Observer #1');
    expect(formatReceiptLine(res.value)).toContain('1d20 [11]');
    expect(formatReceiptLine(res.value)).toContain('Unrevealed Observer #1');
  });

  it('rejects out-of-range physical die faces', () => {
    const res = evaluateCheck({
      id: 'bad-face',
      actor: 'hero',
      dice: [20],
      faces: [21],
      method: 'manual',
      terms: [],
      target: 10,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe('INVALID_INPUT');
  });
});
