import { type Result, err, ok } from '@lanternfall/contracts';
import {
  type TypedModifierInput,
  abilityModifier,
  stackTypedTerms,
} from './rules-engine.js';

export interface CharacterChoice {
  readonly id: string;
  readonly kind: 'class-level' | 'feat' | 'trait' | 'skill-ranks' | 'spell-prep' | 'archetype' | 'override';
  readonly label: string;
  readonly packId: string;
  readonly atLevel: number;
  readonly prerequisites?: readonly string[];
  readonly modifiers?: readonly TypedModifierInput[];
}

export interface TemporaryEffect {
  readonly id: string;
  readonly label: string;
  readonly sourceActorId: string;
  readonly startRound: number;
  readonly durationRounds: number;
  readonly expiresOnSourceTurn: boolean;
  readonly expired: boolean;
  readonly modifiers: readonly TypedModifierInput[];
}

export interface EquipmentItem {
  readonly id: string;
  readonly name: string;
  readonly slot: 'armor' | 'shield' | 'shoulders' | 'weapon' | 'ring' | 'carried';
  readonly equipped: boolean;
  readonly massHundredthsLb: number;
  readonly insideContainerId?: string;
  readonly modifiers?: readonly TypedModifierInput[];
}

export interface CharacterBuildDocument {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly role: 'hero' | 'ally';
  readonly controller: 'human' | 'AI';
  readonly level: number;
  readonly xp: number;
  readonly className: string;
  readonly baseScores: Readonly<Record<'Strength' | 'Dexterity' | 'Constitution' | 'Intelligence' | 'Wisdom' | 'Charisma', number>>;
  readonly baseBab: number;
  readonly baseSaves: { readonly Fort: number; readonly Ref: number; readonly Will: number };
  readonly baseMaxHp: number;
  readonly currentHp: number;
  readonly choices: readonly CharacterChoice[];
  readonly equipment: readonly EquipmentItem[];
  readonly temporaryEffects: readonly TemporaryEffect[];
  readonly approvedOverrides: readonly string[];
  readonly unsupportedFields?: Readonly<Record<string, unknown>>;
}

export interface DerivedCharacterStats {
  readonly id: string;
  readonly level: number;
  readonly ac: number;
  readonly touchAc: number;
  readonly flatFootedAc: number;
  readonly saves: { readonly Fort: number; readonly Ref: number; readonly Will: number };
  readonly attackBonus: number;
  readonly carriedLoadHundredthsLb: number;
  readonly appliedChoiceCount: number;
  readonly activeEffectCount: number;
}

export interface DraftValidationResult {
  readonly valid: boolean;
  readonly issues: readonly string[];
}

export function validateCharacterDraft(
  draft: CharacterBuildDocument,
  enabledPacks: readonly string[],
): DraftValidationResult {
  const packSet = new Set(enabledPacks);
  const choiceIds = new Set(draft.choices.map((c) => c.id));
  const issues: string[] = [];

  for (const choice of draft.choices) {
    if (!packSet.has(choice.packId)) {
      issues.push(`Choice "${choice.label}" depends on disabled pack "${choice.packId}".`);
    }
    for (const prereq of choice.prerequisites ?? []) {
      if (!choiceIds.has(prereq)) {
        issues.push(`Choice "${choice.label}" is missing prerequisite "${prereq}".`);
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Safely applies a proposed draft edit to a live character ONLY if all prerequisites
 * and pack dependencies pass. On failure (e.g. removing a prerequisite feat in a draft),
 * returns explicit dependency issues and leaves the live character untouched (C04).
 */
export function commitCharacterDraft(
  live: CharacterBuildDocument,
  proposedDraft: CharacterBuildDocument,
  enabledPacks: readonly string[],
): Result<CharacterBuildDocument> {
  const check = validateCharacterDraft(proposedDraft, enabledPacks);
  if (!check.valid) {
    return err({
      code: 'ILLEGAL_ACTION',
      message: `Draft rejected; live character "${live.name}" unchanged: ${check.issues.join(' | ')}`,
      details: { issues: check.issues },
    });
  }
  return ok(proposedDraft);
}

export function computeDerivedCharacterStats(doc: CharacterBuildDocument): DerivedCharacterStats {
  const dexMod = abilityModifier(doc.baseScores.Dexterity);
  const conMod = abilityModifier(doc.baseScores.Constitution);
  const wisMod = abilityModifier(doc.baseScores.Wisdom);
  const strMod = abilityModifier(doc.baseScores.Strength);

  const allMods: TypedModifierInput[] = [];
  for (const ch of doc.choices) {
    if (ch.modifiers) allMods.push(...ch.modifiers);
  }
  for (const eq of doc.equipment) {
    if (eq.equipped && eq.modifiers) allMods.push(...eq.modifiers);
  }
  let activeEffectCount = 0;
  for (const eff of doc.temporaryEffects) {
    if (!eff.expired) {
      activeEffectCount += 1;
      allMods.push(...eff.modifiers);
    } else {
      allMods.push(...eff.modifiers.map((m) => ({ ...m, expired: true })));
    }
  }

  const acMods = allMods.filter((m) => m.label.startsWith('AC:'));
  const touchMods = acMods.filter(
    (m) => m.bonusType !== 'armor' && m.bonusType !== 'shield' && m.bonusType !== 'natural-armor',
  );
  const ffMods = acMods.filter((m) => m.bonusType !== 'dodge');

  const fortMods = allMods.filter((m) => m.label.startsWith('Fort:') || m.label.startsWith('Save:'));
  const refMods = allMods.filter((m) => m.label.startsWith('Ref:') || m.label.startsWith('Save:'));
  const willMods = allMods.filter((m) => m.label.startsWith('Will:') || m.label.startsWith('Save:'));
  const atkMods = allMods.filter((m) => m.label.startsWith('Attack:'));

  const ac = 10 + dexMod + stackTypedTerms(acMods).total;
  const touchAc = 10 + dexMod + stackTypedTerms(touchMods).total;
  const flatFootedAc = 10 + stackTypedTerms(ffMods).total;

  const carriedLoadHundredthsLb = doc.equipment
    .filter((e) => !e.insideContainerId)
    .reduce((sum, e) => sum + e.massHundredthsLb, 0);

  return {
    id: doc.id,
    level: doc.level,
    ac,
    touchAc,
    flatFootedAc,
    saves: {
      Fort: doc.baseSaves.Fort + conMod + stackTypedTerms(fortMods).total,
      Ref: doc.baseSaves.Ref + dexMod + stackTypedTerms(refMods).total,
      Will: doc.baseSaves.Will + wisMod + stackTypedTerms(willMods).total,
    },
    attackBonus: doc.baseBab + strMod + stackTypedTerms(atkMods).total,
    carriedLoadHundredthsLb,
    appliedChoiceCount: doc.choices.length,
    activeEffectCount,
  };
}

export interface ReimportDiff {
  readonly merged: CharacterBuildDocument;
  readonly preservedOverrides: readonly string[];
  readonly preservedCurrentHp: number;
  readonly addedChoiceIds: readonly string[];
  readonly skippedDuplicateChoiceIds: readonly string[];
}

/**
 * Idempotent Hero Lab / portfolio re-import reconciler:
 * - Preserves live currentHp (no free healing on re-import!)
 * - Preserves all approved player overrides (e.g. Mauve Disable Device, Quinn Universalist)
 * - Never duplicates choices or equipment bonuses when re-imported twice!
 */
export function reconcilePortfolioReimport(
  existing: CharacterBuildDocument,
  incomingExport: CharacterBuildDocument,
): ReimportDiff {
  const existingChoiceIds = new Set(existing.choices.map((c) => c.id));
  const addedChoiceIds: string[] = [];
  const skippedDuplicateChoiceIds: string[] = [];
  const mergedChoices = [...existing.choices];

  for (const ch of incomingExport.choices) {
    if (existingChoiceIds.has(ch.id)) {
      skippedDuplicateChoiceIds.push(ch.id);
    } else {
      mergedChoices.push(ch);
      addedChoiceIds.push(ch.id);
    }
  }

  const existingEqIds = new Set(existing.equipment.map((e) => e.id));
  const mergedEquipment = [...existing.equipment];
  for (const eq of incomingExport.equipment) {
    if (!existingEqIds.has(eq.id)) {
      mergedEquipment.push(eq);
    }
  }

  const merged: CharacterBuildDocument = {
    ...existing,
    choices: mergedChoices,
    equipment: mergedEquipment,
    currentHp: existing.currentHp, // never free-heal on re-import
    approvedOverrides: [...existing.approvedOverrides],
    ...(incomingExport.unsupportedFields
      ? { unsupportedFields: { ...(existing.unsupportedFields ?? {}), ...incomingExport.unsupportedFields } }
      : existing.unsupportedFields
        ? { unsupportedFields: existing.unsupportedFields }
        : {}),
  };

  return {
    merged,
    preservedOverrides: existing.approvedOverrides,
    preservedCurrentHp: existing.currentHp,
    addedChoiceIds,
    skippedDuplicateChoiceIds,
  };
}
