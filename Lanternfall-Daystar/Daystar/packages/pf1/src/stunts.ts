export interface StuntProposal {
  readonly id: string;
  readonly title: string;
  readonly normalOption: string;
  readonly creativeOption: {
    readonly actionCost: string;
    readonly checkLabel: string;
    readonly targetDc: number;
    readonly successEffect: string;
    readonly failureEffect: string;
    readonly duration: string;
  };
  readonly requiresConfirmation: true;
  readonly scope: 'one-off' | 'scene' | 'campaign-precedent';
}

export interface StuntPrecedent {
  readonly id: string;
  readonly revision: number;
  readonly keywords: readonly string[];
  readonly summary: string;
  readonly acceptedScope: 'one-off' | 'scene' | 'campaign-precedent';
  readonly ruleCitation: string;
}

export class PrecedentLog {
  private readonly items: StuntPrecedent[] = [];

  record(entry: StuntPrecedent): void {
    this.items.push(entry);
  }

  search(query: string): readonly StuntPrecedent[] {
    const q = query.trim().toLowerCase();
    if (!q) return [...this.items];
    return this.items.filter(
      (item) =>
        item.summary.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.toLowerCase().includes(q)),
    );
  }
}

export function buildCreativeAdjudicationPreview(input: {
  readonly id: string;
  readonly title: string;
  readonly normalOption: string;
  readonly actionCost: string;
  readonly checkLabel: string;
  readonly targetDc: number;
  readonly successEffect: string;
  readonly failureEffect: string;
  readonly duration: string;
  readonly scope?: 'one-off' | 'scene' | 'campaign-precedent';
}): StuntProposal {
  return {
    id: input.id,
    title: input.title,
    normalOption: input.normalOption,
    creativeOption: {
      actionCost: input.actionCost,
      checkLabel: input.checkLabel,
      targetDc: input.targetDc,
      successEffect: input.successEffect,
      failureEffect: input.failureEffect,
      duration: input.duration,
    },
    requiresConfirmation: true,
    scope: input.scope ?? 'one-off',
  };
}
