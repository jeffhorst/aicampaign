import { describe, expect, it } from 'vitest';
import {
  PhysicalDiceTraySession,
  type TrayCalibrationProfile,
  type TrayFrameObservation,
  evaluateTrayReplayFixture,
} from './dice-tray.js';

const DEFAULT_PROFILE: TrayCalibrationProfile = {
  calibrationId: 'fixture-tray-d20-v1',
  dieSides: 20,
  quietWindowMs: 400,
  minConfidence: 0.9,
  trayPolygon: [
    { x: 100, y: 100 },
    { x: 500, y: 100 },
    { x: 500, y: 400 },
    { x: 100, y: 400 },
  ],
};

function makeFrame(overrides: Partial<TrayFrameObservation>): TrayFrameObservation {
  return {
    frameId: 'f',
    timestampMs: 1000,
    motionDetected: false,
    handInFrame: false,
    trayShifted: false,
    detectedDiceCount: 1,
    clippedOrOccluded: false,
    cocked: false,
    ambiguousSixNine: false,
    candidateFace: 14,
    empiricalConfidence: 0.96,
    cameraConnected: true,
    permissionGranted: true,
    ...overrides,
  };
}

describe('Phase 04: Physical dice tray spike & E01 Dice invariants (fixture-only)', () => {
  it('E01 Dice: handles stale frames, stationary repeat, tray shift, ambiguity, camera loss, and manual fallback without inventing rolls', () => {
    const session = new PhysicalDiceTraySession({
      requestId: 'roll-door-1',
      expectedSides: [20],
      armedAtMs: 1000,
      profile: DEFAULT_PROFILE,
    });

    // 1. Stale frame before armedAtMs -> ignored
    expect(session.ingestFrame(makeFrame({ timestampMs: 900, candidateFace: 20 })).state).toBe('requested');

    // 2. Stationary leftover die without new motion -> stays requested
    expect(session.ingestFrame(makeFrame({ timestampMs: 1500, motionDetected: false, candidateFace: 20 })).state).toBe(
      'requested',
    );

    // 3. New throw motion -> moving
    expect(session.ingestFrame(makeFrame({ timestampMs: 1600, motionDetected: true, candidateFace: null })).state).toBe(
      'moving',
    );

    // 4. Tray shifted -> review
    const shifted = session.ingestFrame(makeFrame({ timestampMs: 1800, trayShifted: true, candidateFace: 14 }));
    expect(shifted.state).toBe('review');
    expect(shifted.reviewReasons[0]).toContain('Tray shifted');

    // 5. 6/9 ambiguity -> stays in review
    const ambig = session.ingestFrame(makeFrame({ timestampMs: 2000, ambiguousSixNine: true, candidateFace: 6 }));
    expect(ambig.state).toBe('review');
    expect(ambig.reviewReasons[0]).toContain('6/9');

    // 6. Camera permission revoked / lost -> interrupted, NO invented roll, request survives!
    const denied = session.ingestFrame(makeFrame({ timestampMs: 2200, permissionGranted: false }));
    expect(denied.state).toBe('interrupted');
    expect(denied.acceptedFaces).toBeNull();
    expect(denied.requestId).toBe('roll-door-1');

    // 7. Manual raw face confirmation completes exactly once; second confirm conflicts
    const confirmed = session.confirmFaces([9], 'manual');
    expect(confirmed.ok).toBe(true);
    if (confirmed.ok) {
      expect(confirmed.value.acceptedFaces).toEqual([9]);
      expect(confirmed.value.retainedRawFrames).toBe(0);
    }
    expect(session.confirmFaces([9], 'manual').ok).toBe(false);
  });

  it('evaluates labeled replay fixture and requires 400 ms quiet window before candidate', () => {
    const report = evaluateTrayReplayFixture(DEFAULT_PROFILE, [
      {
        throwId: 't1',
        trueFace: 17,
        frames: [
          makeFrame({ timestampMs: 1000, motionDetected: true, candidateFace: null }),
          makeFrame({ timestampMs: 1200, motionDetected: false, candidateFace: 17 }),
          makeFrame({ timestampMs: 1400, motionDetected: false, candidateFace: 17 }),
          makeFrame({ timestampMs: 1650, motionDetected: false, candidateFace: 17 }),
        ],
      },
      {
        throwId: 't2',
        trueFace: 6,
        frames: [
          makeFrame({ timestampMs: 2000, motionDetected: true, candidateFace: null }),
          makeFrame({ timestampMs: 2500, motionDetected: false, ambiguousSixNine: true, candidateFace: 6 }),
        ],
      },
    ]);
    expect(report.provenance).toBe('synthetic-fixture-only');
    expect(report.liveWebcamVerified).toBe(false);
    expect(report.totalThrows).toBe(2);
    expect(report.candidateReachedCount).toBe(1);
    expect(report.manualReviewCount).toBe(1);
    expect(report.incorrectCandidateCount).toBe(0);
    expect(report.p95SettleLatencyMs).toBe(650);
  });
});
