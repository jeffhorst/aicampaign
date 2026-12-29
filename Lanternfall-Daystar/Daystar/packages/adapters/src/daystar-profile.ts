import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  type ActorSheetPublic,
  type InventoryLot,
  type Result,
  err,
  ok,
} from '@lanternfall/contracts';
import type { DaystarProfileData } from '@lanternfall/domain';

interface RawSheetFile {
  readonly actor: {
    readonly id: string;
    readonly role: 'hero' | 'ally';
    readonly name: string;
    readonly controller: 'human' | 'AI';
    readonly portrait: string;
    readonly className: string;
    readonly ancestry?: string;
    readonly level: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly xp: number;
    readonly ac: number;
    readonly touch?: number;
    readonly flatFooted?: number;
    readonly saves: { readonly Fort: number; readonly Ref: number; readonly Will: number };
    readonly speedFeet: number;
    readonly armorPenalty?: number;
    readonly scores?: Record<string, number>;
    readonly skills: Record<string, { readonly ranks: number; readonly total: number; readonly trainedOnly: boolean; readonly conditional: string }>;
    readonly attacks?: Array<{ readonly name: string; readonly attack: string; readonly damage: string; readonly crit: string; readonly equipped?: string }>;
    readonly feats?: string[];
    readonly traits?: string[];
    readonly features?: string[];
    readonly conditions: string[];
    readonly uses: Record<string, { readonly left: number; readonly max: number; readonly refresh: string }>;
    readonly arcaneSchool?: string;
    readonly oppositionSchools?: string[];
    readonly schoolSlots?: number;
    readonly levelOneBook?: string[];
    readonly overrides?: string[];
  };
  readonly lots: InventoryLot[];
}

const SHEET_FILES = ['Nuim.json', 'Mauve.json', 'Quinn.json', 'Sonya.json'] as const;

export interface LoadedDaystarAssets {
  readonly profile: DaystarProfileData;
  readonly portraitFiles: Readonly<Record<string, string>>;
}

/**
 * Loads ONLY the four public player-safe character sheets and their portrait PNG paths.
 * Never opens Campaign/, A-play/GM-ONLY.md, saves/, private/, or .por files.
 */
export function loadDaystarOpeningProfile(workspaceRoot: string): Result<LoadedDaystarAssets> {
  const sheetsDir = resolve(workspaceRoot, 'Party', 'Sheets');
  const avatarsDir = resolve(workspaceRoot, 'Party', 'Avatars');

  const party: ActorSheetPublic[] = [];
  const lots: InventoryLot[] = [];
  const mediaHandles: Record<string, string> = {};
  const portraitFiles: Record<string, string> = {};

  for (const filename of SHEET_FILES) {
    const filePath = join(sheetsDir, filename);
    if (!existsSync(filePath)) {
      return err({
        code: 'NOT_FOUND',
        message: `Daystar public sheet missing: Party/Sheets/${filename}`,
      });
    }

    const parsed = JSON.parse(readFileSync(filePath, 'utf-8')) as RawSheetFile;
    const raw = parsed.actor;
    const portraitId = `portrait-${raw.id}`;
    const avatarName = `${raw.id.charAt(0).toUpperCase()}${raw.id.slice(1)}.png`;
    const avatarPath = join(avatarsDir, avatarName);

    if (existsSync(avatarPath)) {
      mediaHandles[portraitId] = portraitId;
      portraitFiles[portraitId] = avatarPath;
    }

    const actor: ActorSheetPublic = {
      id: raw.id,
      role: raw.role,
      name: raw.name,
      controller: raw.controller,
      portraitId,
      className: raw.className,
      ...(raw.ancestry ? { ancestry: raw.ancestry } : {}),
      level: raw.level,
      hp: raw.hp,
      maxHp: raw.maxHp,
      xp: raw.xp,
      ac: raw.ac,
      ...(raw.touch !== undefined ? { touch: raw.touch } : {}),
      ...(raw.flatFooted !== undefined ? { flatFooted: raw.flatFooted } : {}),
      saves: raw.saves,
      speedFeet: raw.speedFeet,
      ...(raw.armorPenalty !== undefined ? { armorPenalty: raw.armorPenalty } : {}),
      ...(raw.scores ? { scores: raw.scores } : {}),
      skills: raw.skills,
      ...(raw.attacks ? { attacks: raw.attacks } : {}),
      ...(raw.feats ? { feats: raw.feats } : {}),
      ...(raw.traits ? { traits: raw.traits } : {}),
      ...(raw.features ? { features: raw.features } : {}),
      conditions: raw.conditions,
      uses: raw.uses,
      ...(raw.arcaneSchool ? { arcaneSchool: raw.arcaneSchool } : {}),
      ...(raw.oppositionSchools ? { oppositionSchools: raw.oppositionSchools } : {}),
      ...(raw.schoolSlots !== undefined ? { schoolSlots: raw.schoolSlots } : {}),
      ...(raw.levelOneBook ? { levelOneBook: raw.levelOneBook } : {}),
      ...(raw.overrides ? { overrides: raw.overrides } : {}),
    };

    party.push(actor);
    for (const lot of parsed.lots) {
      lots.push({ ...lot });
    }
  }

  // Enforce the two approved human sheet overrides before allowing load
  const mauve = party.find((a) => a.id === 'mauve');
  const quinn = party.find((a) => a.id === 'quinn');
  const nuim = party.find((a) => a.id === 'nuim');

  if (!nuim || nuim.controller !== 'human' || nuim.role !== 'hero') {
    return err({ code: 'INTERNAL_ERROR', message: 'Daystar invariant failed: Nuim must be the sole human hero.' });
  }
  if (!mauve || mauve.skills['Disable Device']?.ranks !== 2 || mauve.skills['Disable Device']?.total !== 12) {
    return err({ code: 'INTERNAL_ERROR', message: 'Daystar invariant failed: Mauve Disable Device override missing.' });
  }
  if (!quinn || quinn.arcaneSchool !== 'Universalist' || quinn.schoolSlots !== 0) {
    return err({ code: 'INTERNAL_ERROR', message: 'Daystar invariant failed: Quinn Universalist override missing.' });
  }
  if (party.some((a) => a.level !== 2 || a.xp !== 2000)) {
    return err({ code: 'INTERNAL_ERROR', message: 'Daystar invariant failed: all four heroes must start at level 2 and 2,000 XP.' });
  }

  return ok({
    profile: { party, lots, mediaHandles },
    portraitFiles,
  });
}
