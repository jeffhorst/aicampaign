import { type Result, err, ok } from '@lanternfall/contracts';

export type TrayState =
  | 'requested'
  | 'moving'
  | 'candidate'
  | 'review'
  | 'accepted'
  | 'interrupted';

export interface TrayCalibrationProfile {
  readonly calibrationId: string;
  readonly dieSides: number;
  readonly quietWindowMs: number;
  readonly minConfidence: number;
  readonly trayPolygon: readonly { readonly x: number; readonly y: number }[];
}

export interface TrayFrameObservation {
  readonly frameId: string;
  readonly timestampMs: number;
  readonly motionDetected: boolean;
  readonly handInFrame: boolean;
  readonly trayShifted: boolean;
  readonly detectedDiceCount: number;
  readonly clippedOrOccluded: boolean;
  readonly cocked: boolean;
  readonly ambiguousSixNine: boolean;
  readonly candidateFace: number | null;
  readonly empiricalConfidence: number;
  readonly cameraConnected: boolean;
  readonly permissionGranted: boolean;
}

export interface TraySessionSnapshot {
  readonly requestId: string;
  readonly expectedSides: readonly number[];
  readonly armedAtMs: number;
  readonly state: TrayState;
  readonly sawMotionSinceArm: boolean;
  readonly stableSinceMs: number | null;
  readonly candidateFace: number | null;
  readonly reviewReasons: readonly string[];
  readonly acceptedFaces: readonly number[] | null;
  readonly acceptedMethod: 'camera' | 'manual' | null;
  readonly retainedRawFrames: 0;
}

/**
 * Ephemeral local d20 tray state machine per E-immersion/DICE.md.
 * Never retains raw images, never invents a PC die face on camera loss/denial,
 * and rejects stationary dice left over from a prior action.
 */
export class PhysicalDiceTraySession {
  private readonly profile: TrayCalibrationProfile;
  private snapshot: TraySessionSnapshot;

  constructor(options: {
    readonly requestId: string;
    readonly expectedSides: readonly number[];
    readonly armedAtMs: number;
    readonly profile: TrayCalibrationProfile;
  }) {
    this.profile = options.profile;
    this.snapshot = {
      requestId: options.requestId,
      expectedSides: [...options.expectedSides],
      armedAtMs: options.armedAtMs,
      state: 'requested',
      sawMotionSinceArm: false,
      stableSinceMs: null,
      candidateFace: null,
      reviewReasons: [],
      acceptedFaces: null,
      acceptedMethod: null,
      retainedRawFrames: 0,
    };
  }

  getState(): TraySessionSnapshot {
    return this.snapshot;
  }

  ingestFrame(frame: TrayFrameObservation): TraySessionSnapshot {
    if (this.snapshot.state === 'accepted') {
      return this.snapshot;
    }

    // 1. Permission denied or camera lost -> interrupted; pending request survives, NEVER invent a roll
    if (!frame.permissionGranted || !frame.cameraConnected) {
      const reason = !frame.permissionGranted
        ? 'Camera permission denied; enter physical die face manually.'
        : 'Camera disconnected mid-throw; pending request preserved for reconnect or manual entry.';
      this.snapshot = {
        ...this.snapshot,
        state: 'interrupted',
        stableSinceMs: null,
        reviewReasons: [reason],
      };
      return this.snapshot;
    }

    // 2. Stale frame captured before this request was armed -> ignore
    if (frame.timestampMs < this.snapshot.armedAtMs) {
      this.snapshot = {
        ...this.snapshot,
        reviewReasons: ['Stale frame ignored (timestamp predates request arming).'],
      };
      return this.snapshot;
    }

    // 3. Tray moved / recalibration needed -> force review
    if (frame.trayShifted) {
      this.snapshot = {
        ...this.snapshot,
        state: 'review',
        stableSinceMs: null,
        reviewReasons: ['Tray shifted outside calibrated polygon; recalibrate or confirm face manually.'],
      };
      return this.snapshot;
    }

    // 4. Motion or hand present -> moving state (arms new release)
    if (frame.motionDetected || frame.handInFrame) {
      this.snapshot = {
        ...this.snapshot,
        state: 'moving',
        sawMotionSinceArm: true,
        stableSinceMs: null,
        candidateFace: null,
        reviewReasons: [],
      };
      return this.snapshot;
    }

    // 5. Never accept a stationary die left over from a previous throw without a new release/motion!
    if (!this.snapshot.sawMotionSinceArm) {
      this.snapshot = {
        ...this.snapshot,
        state: 'requested',
        reviewReasons: ['Ignoring stationary die from prior turn; waiting for tray clear or new throw motion.'],
      };
      return this.snapshot;
    }

    // 6. Check edge cases requiring manual review
    const reasons: string[] = [];
    if (frame.detectedDiceCount !== this.snapshot.expectedSides.length) {
      reasons.push(`Expected ${this.snapshot.expectedSides.length} die, saw ${frame.detectedDiceCount}.`);
    }
    if (frame.clippedOrOccluded) {
      reasons.push('Die is partially clipped or occluded.');
    }
    if (frame.cocked) {
      reasons.push('Die appears cocked.');
    }
    if (frame.ambiguousSixNine) {
      reasons.push('Ambiguous 6/9 orientation requires confirmation.');
    }
    const maxSides = this.snapshot.expectedSides[0] ?? 20;
    if (
      frame.candidateFace === null ||
      !Number.isInteger(frame.candidateFace) ||
      frame.candidateFace < 1 ||
      frame.candidateFace > maxSides
    ) {
      reasons.push('No valid top face detected.');
    } else if (frame.empiricalConfidence < this.profile.minConfidence) {
      reasons.push(
        `Empirical confidence ${(frame.empiricalConfidence * 100).toFixed(1)}% below threshold ${(this.profile.minConfidence * 100).toFixed(1)}%.`,
      );
    }

    if (reasons.length > 0) {
      this.snapshot = {
        ...this.snapshot,
        state: 'review',
        stableSinceMs: null,
        candidateFace: frame.candidateFace,
        reviewReasons: reasons,
      };
      return this.snapshot;
    }

    // 7. Require quiet window (e.g. 400 ms) of consistent stable frames before offering candidate
    const sameCandidate = this.snapshot.candidateFace === frame.candidateFace;
    const stableStart = sameCandidate && this.snapshot.stableSinceMs !== null
      ? this.snapshot.stableSinceMs
      : frame.timestampMs;

    if (frame.timestampMs - stableStart < this.profile.quietWindowMs) {
      this.snapshot = {
        ...this.snapshot,
        state: 'moving',
        stableSinceMs: stableStart,
        candidateFace: frame.candidateFace,
        reviewReasons: [],
      };
      return this.snapshot;
    }

    this.snapshot = {
      ...this.snapshot,
      state: 'candidate',
      stableSinceMs: stableStart,
      candidateFace: frame.candidateFace,
      reviewReasons: [],
    };
    return this.snapshot;
  }

  /**
   * Explicit human confirmation or typed correction; commits at most once.
   */
  confirmFaces(faces: readonly number[], method: 'camera' | 'manual'): Result<TraySessionSnapshot> {
    if (this.snapshot.state === 'accepted') {
      return err({
        code: 'CONFLICT',
        message: `Tray request "${this.snapshot.requestId}" was already accepted.`,
      });
    }
    if (faces.length !== this.snapshot.expectedSides.length) {
      return err({
        code: 'INVALID_INPUT',
        message: `Expected ${this.snapshot.expectedSides.length} die face(s).`,
      });
    }
    for (let i = 0; i < faces.length; i += 1) {
      const f = faces[i]!;
      const s = this.snapshot.expectedSides[i]!;
      if (!Number.isInteger(f) || f < 1 || f > s) {
        return err({ code: 'INVALID_INPUT', message: `Face ${f} out of range for d${s}.` });
      }
    }

    this.snapshot = {
      ...this.snapshot,
      state: 'accepted',
      acceptedFaces: [...faces],
      acceptedMethod: method,
      reviewReasons: [],
    };
    return ok(this.snapshot);
  }
}

export interface LabeledThrowFixture {
  readonly throwId: string;
  readonly trueFace: number;
  readonly frames: readonly TrayFrameObservation[];
}

export interface FixtureEvaluationReport {
  readonly provenance: 'synthetic-fixture-only';
  readonly liveWebcamVerified: false;
  readonly totalThrows: number;
  readonly candidateReachedCount: number;
  readonly manualReviewCount: number;
  readonly interruptedCount: number;
  readonly incorrectCandidateCount: number;
  readonly p95SettleLatencyMs: number;
}

export function evaluateTrayReplayFixture(
  profile: TrayCalibrationProfile,
  throws: readonly LabeledThrowFixture[],
): FixtureEvaluationReport {
  let candidateReachedCount = 0;
  let manualReviewCount = 0;
  let interruptedCount = 0;
  let incorrectCandidateCount = 0;
  const latencies: number[] = [];

  for (const trial of throws) {
    const firstTs = trial.frames[0]?.timestampMs ?? 0;
    const session = new PhysicalDiceTraySession({
      requestId: `fixture-${trial.throwId}`,
      expectedSides: [profile.dieSides],
      armedAtMs: firstTs,
      profile,
    });
    let settledAt: number | null = null;
    for (const frame of trial.frames) {
      const st = session.ingestFrame(frame);
      if (st.state === 'candidate' && settledAt === null) {
        settledAt = frame.timestampMs;
      }
    }
    const finalState = session.getState();
    if (finalState.state === 'candidate') {
      candidateReachedCount += 1;
      if (finalState.candidateFace !== trial.trueFace) {
        incorrectCandidateCount += 1;
      }
      if (settledAt !== null) {
        latencies.push(Math.max(0, settledAt - firstTs));
      }
    } else if (finalState.state === 'review') {
      manualReviewCount += 1;
    } else if (finalState.state === 'interrupted') {
      interruptedCount += 1;
    }
  }

  latencies.sort((a, b) => a - b);
  const p95Index = latencies.length > 0 ? Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95)) : 0;

  return {
    provenance: 'synthetic-fixture-only',
    liveWebcamVerified: false,
    totalThrows: throws.length,
    candidateReachedCount,
    manualReviewCount,
    interruptedCount,
    incorrectCandidateCount,
    p95SettleLatencyMs: latencies[p95Index] ?? 0,
  };
}
