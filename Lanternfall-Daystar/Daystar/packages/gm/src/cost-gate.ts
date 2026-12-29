import { type Result, err, ok } from '@lanternfall/contracts';

/** 1 US cent = 10,000 integer microcurrency units (1e-6 USD). */
export const MICROS_PER_CENT = 10_000;

export interface ProviderPriceRecord {
  readonly providerId: string;
  readonly modelId: string;
  readonly inputMicrosPer1kTokens: number;
  readonly outputMicrosPer1kTokens: number;
  readonly reasoningMicrosPer1kTokens?: number;
  readonly verifiedAtIso: string;
  readonly expiresAtIso: string;
  readonly billingTier: 'free-verified-no-billing' | 'paid-capped';
  readonly sourceNote: string;
}

export interface CostGateConfig {
  readonly cloudEnabled: boolean;
  readonly dailyLimitCents: number;
  readonly monthlyLimitCents: number;
  readonly prices: ReadonlyMap<string, ProviderPriceRecord>;
  readonly now?: () => Date;
}

export interface CostReservation {
  readonly reservationId: string;
  readonly idempotencyKey: string;
  readonly providerId: string;
  readonly modelId: string;
  readonly reservedMicros: number;
  readonly status: 'pending' | 'settled' | 'released';
  readonly settledMicros?: number;
}

export interface UsageEstimateInput {
  readonly providerId: string;
  readonly modelId: string;
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  readonly maxReasoningTokens?: number;
  readonly maxRetries?: number;
}

export interface CostLedgerSummary {
  readonly cloudEnabled: boolean;
  readonly dailyLimitMicros: number;
  readonly monthlyLimitMicros: number;
  readonly dailyCommittedAndPendingMicros: number;
  readonly monthlyCommittedAndPendingMicros: number;
  readonly remainingDailyMicros: number;
  readonly remainingMonthlyMicros: number;
  readonly reservationCount: number;
}

/**
 * Atomic synchronous integer-microcurrency cost gate per F-architecture/PROVIDERS.md.
 * Default allowance is 0 cents / cloud disabled.
 * Rounds upper bounds UPWARD, deduplicates retries by idempotencyKey,
 * and ensures two concurrent requests competing for the final cent cannot both reserve.
 */
export class CostGate {
  private readonly cloudEnabled: boolean;
  private readonly dailyLimitMicros: number;
  private readonly monthlyLimitMicros: number;
  private readonly prices: ReadonlyMap<string, ProviderPriceRecord>;
  private readonly now: () => Date;
  private readonly reservations = new Map<string, CostReservation>();
  private readonly byIdempotencyKey = new Map<string, string>();
  private seq = 0;

  constructor(config: CostGateConfig) {
    this.cloudEnabled = config.cloudEnabled;
    this.dailyLimitMicros = Math.max(0, Math.floor(config.dailyLimitCents)) * MICROS_PER_CENT;
    this.monthlyLimitMicros = Math.max(0, Math.floor(config.monthlyLimitCents)) * MICROS_PER_CENT;
    this.prices = config.prices;
    this.now = config.now ?? (() => new Date());
  }

  estimateUpperBoundMicros(input: UsageEstimateInput): Result<number> {
    const key = `${input.providerId}:${input.modelId}`;
    const price = this.prices.get(key);
    if (!price) {
      return err({
        code: 'FORBIDDEN',
        message: `Unknown price table for provider/model "${key}". Paid dispatch blocked.`,
      });
    }
    const nowMs = this.now().getTime();
    const expiresMs = Date.parse(price.expiresAtIso);
    if (Number.isNaN(expiresMs) || nowMs > expiresMs) {
      return err({
        code: 'FORBIDDEN',
        message: `Price verification for "${key}" expired at ${price.expiresAtIso}. Reverify before dispatch.`,
      });
    }
    if (
      !Number.isFinite(input.maxInputTokens) ||
      !Number.isFinite(input.maxOutputTokens) ||
      input.maxInputTokens < 0 ||
      input.maxOutputTokens < 0
    ) {
      return err({
        code: 'INVALID_INPUT',
        message: 'Unknown or negative upper bound token counts block paid work.',
      });
    }

    const retries = Math.max(0, Math.floor(input.maxRetries ?? 0));
    const multiplier = 1 + retries;
    const inMicros = Math.ceil((input.maxInputTokens * price.inputMicrosPer1kTokens) / 1000);
    const outMicros = Math.ceil((input.maxOutputTokens * price.outputMicrosPer1kTokens) / 1000);
    const reasonMicros = Math.ceil(
      ((input.maxReasoningTokens ?? 0) * (price.reasoningMicrosPer1kTokens ?? price.outputMicrosPer1kTokens)) / 1000,
    );
    return ok((inMicros + outMicros + reasonMicros) * multiplier);
  }

  private currentCommittedAndPendingMicros(): number {
    let total = 0;
    for (const r of this.reservations.values()) {
      if (r.status === 'pending') total += r.reservedMicros;
      if (r.status === 'settled') total += r.settledMicros ?? r.reservedMicros;
    }
    return total;
  }

  reserve(idempotencyKey: string, input: UsageEstimateInput): Result<CostReservation> {
    if (!this.cloudEnabled) {
      return err({
        code: 'FORBIDDEN',
        message: 'External cloud providers are disabled by policy (cloudEnabled=false). Local failure never grants cloud permission.',
      });
    }

    // Deduplicate retries: same idempotencyKey returns existing pending/settled reservation with zero double-charge
    const existingId = this.byIdempotencyKey.get(idempotencyKey);
    if (existingId) {
      const existing = this.reservations.get(existingId);
      if (existing) {
        return ok(existing);
      }
    }

    const est = this.estimateUpperBoundMicros(input);
    if (!est.ok) return est;
    const upperBoundMicros = est.value;

    const used = this.currentCommittedAndPendingMicros();
    if (used + upperBoundMicros > this.dailyLimitMicros) {
      return err({
        code: 'FORBIDDEN',
        message: `Daily cost ceiling exceeded: need ${upperBoundMicros} micros, remaining ${Math.max(0, this.dailyLimitMicros - used)} micros.`,
      });
    }
    if (used + upperBoundMicros > this.monthlyLimitMicros) {
      return err({
        code: 'FORBIDDEN',
        message: `Monthly cost ceiling exceeded: need ${upperBoundMicros} micros, remaining ${Math.max(0, this.monthlyLimitMicros - used)} micros.`,
      });
    }

    this.seq += 1;
    const reservation: CostReservation = {
      reservationId: `res-${this.seq}`,
      idempotencyKey,
      providerId: input.providerId,
      modelId: input.modelId,
      reservedMicros: upperBoundMicros,
      status: 'pending',
    };
    this.reservations.set(reservation.reservationId, reservation);
    this.byIdempotencyKey.set(idempotencyKey, reservation.reservationId);
    return ok(reservation);
  }

  settle(reservationId: string, actualMicros: number): Result<CostReservation> {
    const existing = this.reservations.get(reservationId);
    if (!existing) {
      return err({ code: 'NOT_FOUND', message: `Reservation "${reservationId}" not found.` });
    }
    if (existing.status === 'settled') {
      return ok(existing);
    }
    const settled: CostReservation = {
      ...existing,
      status: 'settled',
      settledMicros: Math.max(0, Math.ceil(actualMicros)),
    };
    this.reservations.set(reservationId, settled);
    return ok(settled);
  }

  release(reservationId: string): Result<CostReservation> {
    const existing = this.reservations.get(reservationId);
    if (!existing) {
      return err({ code: 'NOT_FOUND', message: `Reservation "${reservationId}" not found.` });
    }
    if (existing.status !== 'pending') {
      return ok(existing);
    }
    const released: CostReservation = { ...existing, status: 'released' };
    this.reservations.set(reservationId, released);
    return ok(released);
  }

  getSummary(): CostLedgerSummary {
    const used = this.currentCommittedAndPendingMicros();
    return {
      cloudEnabled: this.cloudEnabled,
      dailyLimitMicros: this.dailyLimitMicros,
      monthlyLimitMicros: this.monthlyLimitMicros,
      dailyCommittedAndPendingMicros: used,
      monthlyCommittedAndPendingMicros: used,
      remainingDailyMicros: Math.max(0, this.dailyLimitMicros - used),
      remainingMonthlyMicros: Math.max(0, this.monthlyLimitMicros - used),
      reservationCount: this.reservations.size,
    };
  }
}
