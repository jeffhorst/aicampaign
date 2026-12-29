import { describe, expect, it } from 'vitest';
import {
  SeededRng,
  applyCommand,
  createSunkenLockhouseSnapshot,
  evaluateHypotheticalPreview,
} from './index.js';

describe('Phase 01 domain transitions and acceptance invariants', () => {
  it('A01 Agency: hypothetical preview never mutates state, clock, or pending rolls', () => {
    const snap = createSunkenLockhouseSnapshot({
      campaignId: 'trial-a01',
      branchId: 'main',
      heroName: 'Rowan',
    });
    const beforeJson = JSON.stringify(snap);
    const preview = evaluateHypotheticalPreview(snap, {
      kind: 'hypothetical',
      question: 'Could I leap across the slick stone gap?',
    });
    expect(preview.mutated).toBe(false);
    expect(preview.revision).toBe(0);
    expect(preview.observableRisks).toContain('slick');
    expect(JSON.stringify(snap)).toBe(beforeJson);
  });

  it('A02 Companions: follows legitimate order and challenges harm to innocent with alternative', () => {
    const snap = createSunkenLockhouseSnapshot({
      campaignId: 'trial-a02',
      branchId: 'main',
      heroName: 'Rowan',
    });
    const rng = new SeededRng(100);
    const first = applyCommand(
      snap,
      {
        id: 'cmd-hold',
        expectedRevision: 0,
        type: 'companion-order',
        data: { actorId: 'tamsin', orderText: 'Hold the towpath door.' },
      },
      rng,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.events[0]?.kind).toBe('companion-accepted-order');

    const second = applyCommand(
      first.value.nextSnapshot,
      {
        id: 'cmd-harm',
        expectedRevision: 1,
        type: 'companion-order',
        data: { actorId: 'tamsin', orderText: 'Poison the unarmed innocent ferryman.' },
      },
      rng,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.events[0]?.kind).toBe('companion-challenged-order');
    const lastEntry = second.value.nextSnapshot.publicView.journal.at(-1);
    expect(lastEntry?.text).toContain('will not strike an unarmed bystander');
    expect(lastEntry?.text).toContain('instead');
  });

  it('A05 Feedback: concise mode shortens beat and expires on pause/close', () => {
    const snap = createSunkenLockhouseSnapshot({
      campaignId: 'trial-a05',
      branchId: 'main',
      heroName: 'Rowan',
    });
    const rng = new SeededRng(7);
    const fb = applyCommand(
      snap,
      {
        id: 'cmd-fb',
        expectedRevision: 0,
        type: 'set-feedback',
        data: { brevity: 'concise', note: 'Keep banter tight tonight' },
      },
      rng,
    );
    expect(fb.ok).toBe(true);
    if (!fb.ok) return;
    expect(fb.value.nextSnapshot.publicView.feedback.brevity).toBe('concise');

    const actConcise = applyCommand(
      fb.value.nextSnapshot,
      {
        id: 'cmd-act',
        expectedRevision: 1,
        type: 'declare-action',
        data: { text: 'I muffle the chain and ease the grate up.', approachId: 'muffle-grate' },
      },
      rng,
    );
    const actStandard = applyCommand(
      snap,
      {
        id: 'cmd-act',
        expectedRevision: 0,
        type: 'declare-action',
        data: { text: 'I muffle the chain and ease the grate up.', approachId: 'muffle-grate' },
      },
      rng,
    );
    expect(actConcise.ok && actStandard.ok).toBe(true);
    if (!actConcise.ok || !actStandard.ok) return;
    const conciseLen = actConcise.value.nextSnapshot.publicView.journal.at(-1)!.text.length;
    const standardLen = actStandard.value.nextSnapshot.publicView.journal.at(-1)!.text.length;
    expect(conciseLen).toBeLessThan(standardLen);

    const paused = applyCommand(
      actConcise.value.nextSnapshot,
      {
        id: 'cmd-pause',
        expectedRevision: 2,
        type: 'pause-session',
        data: {},
      },
      rng,
    );
    expect(paused.ok).toBe(true);
    if (!paused.ok) return;
    expect(paused.value.nextSnapshot.publicView.feedback.brevity).toBe('standard');
    expect(paused.value.nextSnapshot.publicView.elapsedSeconds).toBe(0);
  });
});
