export interface RulePackDefinition {
  readonly id: string;
  readonly title: string;
  readonly edition: 'PF1e';
  readonly version: string;
  readonly dependencies: readonly string[];
  readonly exclusions: readonly string[];
  readonly anchors: readonly {
    readonly id: string;
    readonly heading: string;
    readonly locator: string;
  }[];
}

export interface HouseRuling {
  readonly id: string;
  readonly title: string;
  readonly rulingText: string;
  readonly scope: 'campaign' | 'session' | 'scene';
  readonly effectiveFromRevision: number;
  readonly expiresAtRevision?: number;
}

export interface CharacterGrantDependency {
  readonly grantId: string;
  readonly label: string;
  readonly packId: string;
  readonly requiresGrants?: readonly string[];
}

export interface DependencyIssue {
  readonly grantId: string;
  readonly label: string;
  readonly reason: string;
}

export const BUILTIN_PF1_PACKS: readonly RulePackDefinition[] = [
  {
    id: 'core-pf1',
    title: 'Pathfinder First Edition Core Rulebook',
    edition: 'PF1e',
    version: '1.0.0',
    dependencies: [],
    exclusions: [],
    anchors: [
      { id: 'crb-ability-scores', heading: 'Getting Started · Ability Modifiers', locator: 'CRB:GettingStarted#AbilityModifiers' },
      { id: 'crb-bonus-stacking', heading: 'Common Terms · Stacking', locator: 'CRB:CommonTerms#Stacking' },
      { id: 'crb-combat-attack', heading: 'Combat · Attack Rolls & Critical Hits', locator: 'CRB:Combat#AttackRolls' },
      { id: 'crb-combat-dr', heading: 'Special Abilities · Damage Reduction', locator: 'CRB:SpecialAbilities#DR' },
      { id: 'crb-skills-opposed', heading: 'Skills · Opposed Checks', locator: 'CRB:Skills#OpposedChecks' },
    ],
  },
  {
    id: 'unchained-rogue',
    title: 'Pathfinder Unchained · Unchained Rogue',
    edition: 'PF1e',
    version: '1.0.0',
    dependencies: ['core-pf1'],
    exclusions: [],
    anchors: [
      { id: 'pu-rogue-finesse', heading: 'Unchained Rogue · Finesse Training', locator: 'PU:Classes#UnchainedRogue' },
    ],
  },
  {
    id: 'portfolio-grants',
    title: 'Imported Portfolio Character Grants',
    edition: 'PF1e',
    version: '1.0.0',
    dependencies: ['core-pf1'],
    exclusions: [],
    anchors: [
      { id: 'pg-overrides', heading: 'Approved Player Sheet Overrides', locator: 'Local:Party/Mechanics.md' },
    ],
  },
  {
    id: 'bellwater-campaign',
    title: 'Bellwater Campaign Pack',
    edition: 'PF1e',
    version: '1.0.0',
    dependencies: ['core-pf1', 'unchained-rogue', 'portfolio-grants'],
    exclusions: [],
    anchors: [
      { id: 'bw-gear', heading: 'Bellwater Gear Policy', locator: 'Local:config/table.json' },
    ],
  },
];

export class RulePackRegistry {
  private readonly packs = new Map<string, RulePackDefinition>();
  private readonly houseRulings: HouseRuling[] = [];

  constructor(initialPacks: readonly RulePackDefinition[] = BUILTIN_PF1_PACKS) {
    for (const pack of initialPacks) {
      this.packs.set(pack.id, pack);
    }
  }

  registerPack(pack: RulePackDefinition): void {
    this.packs.set(pack.id, pack);
  }

  addHouseRuling(ruling: HouseRuling): void {
    this.houseRulings.push(ruling);
  }

  getActiveHouseRulings(revision: number): readonly HouseRuling[] {
    return this.houseRulings.filter(
      (r) =>
        revision >= r.effectiveFromRevision &&
        (r.expiresAtRevision === undefined || revision < r.expiresAtRevision),
    );
  }

  resolveEnabledPacks(requestedPackIds: readonly string[]): {
    readonly valid: boolean;
    readonly enabled: readonly RulePackDefinition[];
    readonly issues: readonly string[];
  } {
    const requested = new Set(requestedPackIds);
    const enabled: RulePackDefinition[] = [];
    const issues: string[] = [];

    for (const id of requestedPackIds) {
      const pack = this.packs.get(id);
      if (!pack) {
        issues.push(`Unknown rule pack "${id}".`);
        continue;
      }
      for (const dep of pack.dependencies) {
        if (!requested.has(dep)) {
          issues.push(`Pack "${id}" requires disabled/missing dependency "${dep}".`);
        }
      }
      for (const excl of pack.exclusions) {
        if (requested.has(excl)) {
          issues.push(`Pack "${id}" conflicts with excluded pack "${excl}".`);
        }
      }
      enabled.push(pack);
    }

    return { valid: issues.length === 0, enabled, issues };
  }

  validateDraftDependencies(
    enabledPackIds: readonly string[],
    grants: readonly CharacterGrantDependency[],
  ): readonly DependencyIssue[] {
    const enabledSet = new Set(enabledPackIds);
    const grantIds = new Set(grants.map((g) => g.grantId));
    const issues: DependencyIssue[] = [];

    for (const grant of grants) {
      if (!enabledSet.has(grant.packId)) {
        issues.push({
          grantId: grant.grantId,
          label: grant.label,
          reason: `Depends on disabled rule pack "${grant.packId}".`,
        });
      }
      for (const req of grant.requiresGrants ?? []) {
        if (!grantIds.has(req)) {
          issues.push({
            grantId: grant.grantId,
            label: grant.label,
            reason: `Missing prerequisite grant "${req}".`,
          });
        }
      }
    }

    return issues;
  }
}
