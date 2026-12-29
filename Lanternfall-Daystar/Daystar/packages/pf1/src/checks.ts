import {
  type ModifierTerm,
  type Result,
  type RollMethod,
  type RollReceipt,
  err,
  ok,
} from '@lanternfall/contracts';

export const RULES_VERSION = 'pf1e-core-0.1.0';

export interface CheckEvaluationInput {
  readonly id: string;
  readonly actor: string;
  readonly dice: readonly number[];
  readonly faces: readonly number[];
  readonly method: RollMethod;
  readonly terms: readonly ModifierTerm[];
  readonly target: number;
  readonly opposed?: {
    readonly actorLabel: string;
    readonly dice: readonly number[];
    readonly faces: readonly number[];
    readonly terms: readonly ModifierTerm[];
  };
}

export function validateFacesForDice(
  dice: readonly number[],
  faces: readonly number[],
): Result<void> {
  if (dice.length !== faces.length) {
    return err({
      code: 'INVALID_INPUT',
      message: `Expected ${dice.length} die face(s) for ${formatDiceSpec(dice)}, received ${faces.length}.`,
    });
  }
  for (let i = 0; i < dice.length; i += 1) {
    const sides = dice[i];
    const face = faces[i];
    if (sides === undefined || face === undefined || !Number.isInteger(face) || face < 1 || face > sides) {
      return err({
        code: 'INVALID_INPUT',
        message: `Die #${i + 1} (d${sides ?? '?'}) face must be an integer between 1 and ${sides ?? '?'}.`,
      });
    }
  }
  return ok(undefined);
}

export function sumAppliedTerms(terms: readonly ModifierTerm[]): number {
  let total = 0;
  for (const term of terms) {
    if (term.applied) {
      total += term.value;
    }
  }
  return total;
}

export function formatDiceSpec(dice: readonly number[]): string {
  const counts = new Map<number, number>();
  for (const sides of dice) {
    counts.set(sides, (counts.get(sides) ?? 0) + 1);
  }
  return [...counts.entries()].map(([sides, count]) => `${count}d${sides}`).join(' + ');
}

export function evaluateCheck(input: CheckEvaluationInput): Result<RollReceipt> {
  const facesCheck = validateFacesForDice(input.dice, input.faces);
  if (!facesCheck.ok) {
    return facesCheck;
  }

  const faceSum = input.faces.reduce((acc, v) => acc + v, 0);
  const modifierTotal = sumAppliedTerms(input.terms);
  const total = faceSum + modifierTotal;

  let effectiveTarget = input.target;
  let opposedResult: RollReceipt['opposed'];

  if (input.opposed) {
    const oppCheck = validateFacesForDice(input.opposed.dice, input.opposed.faces);
    if (!oppCheck.ok) {
      return oppCheck;
    }
    const oppFaceSum = input.opposed.faces.reduce((acc, v) => acc + v, 0);
    const oppMod = sumAppliedTerms(input.opposed.terms);
    const oppTotal = oppFaceSum + oppMod;
    effectiveTarget = oppTotal;
    opposedResult = {
      actorLabel: input.opposed.actorLabel,
      dice: [...input.opposed.dice],
      faces: [...input.opposed.faces],
      terms: [...input.opposed.terms],
      total: oppTotal,
    };
  }

  const succeeded = total >= effectiveTarget;
  const margin = total - effectiveTarget;
  const outcome = succeeded
    ? margin >= 5
      ? `Success by ${margin} (clear margin)`
      : `Success (met target by ${margin})`
    : `Failure (missed by ${Math.abs(margin)})`;

  const receipt: RollReceipt = {
    id: input.id,
    actor: input.actor,
    dice: [...input.dice],
    faces: [...input.faces],
    method: input.method,
    terms: [...input.terms],
    target: effectiveTarget,
    total,
    outcome,
    ...(opposedResult ? { opposed: opposedResult } : {}),
  };

  return ok(receipt);
}

export function formatReceiptLine(receipt: RollReceipt): string {
  const faceStr = `${formatDiceSpec(receipt.dice)} [${receipt.faces.join(', ')}]`;
  const termParts = receipt.terms.map((t) => {
    const sign = t.value >= 0 ? `+${t.value}` : `${t.value}`;
    return t.applied ? `${sign} ${t.label}` : `(${sign} ${t.label}, not stacked)`;
  });
  const base = `${faceStr} ${termParts.join(' ')} = ${receipt.total}`;
  if (receipt.opposed) {
    const oppFace = `${formatDiceSpec(receipt.opposed.dice)} [${receipt.opposed.faces.join(', ')}]`;
    const oppTerms = receipt.opposed.terms
      .filter((t) => t.applied)
      .map((t) => `${t.value >= 0 ? `+${t.value}` : t.value} ${t.label}`)
      .join(' ');
    return `${base} vs ${receipt.opposed.actorLabel} ${oppFace} ${oppTerms} = ${receipt.opposed.total} -> ${receipt.outcome}`;
  }
  return `${base} vs DC ${receipt.target} -> ${receipt.outcome}`;
}
