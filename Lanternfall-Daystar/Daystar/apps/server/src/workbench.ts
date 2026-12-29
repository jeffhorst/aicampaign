import type { ActorSheetPublic } from '@lanternfall/contracts';
import type { CharacterBuildDocument } from '@lanternfall/pf1';

/**
 * Builds a deterministic, versioned CharacterBuildDocument from a campaign's public actor sheet
 * for the interactive Character Workbench & Advancement Draft preview (Phase 06).
 */
export function buildCharacterWorkbenchDoc(actor: ActorSheetPublic): CharacterBuildDocument {
  const scores = {
    Strength: actor.scores?.['Strength'] ?? 14,
    Dexterity: actor.scores?.['Dexterity'] ?? 14,
    Constitution: actor.scores?.['Constitution'] ?? 14,
    Intelligence: actor.scores?.['Intelligence'] ?? 12,
    Wisdom: actor.scores?.['Wisdom'] ?? 12,
    Charisma: actor.scores?.['Charisma'] ?? 12,
  };

  const isMauve = actor.id === 'mauve';
  const isQuinn = actor.id === 'quinn';
  const isNuim = actor.id === 'nuim';

  const choices: CharacterBuildDocument['choices'] = [
    {
      id: `class-${actor.id}-lv1`,
      kind: 'class-level',
      label: `${actor.className} Level ${actor.level}`,
      packId: isMauve ? 'unchained-rogue' : 'core-pf1',
      atLevel: 1,
    },
    ...(isNuim
      ? [
          {
            id: 'prof-greatsword',
            kind: 'class-level' as const,
            label: 'Martial Weapon Proficiency (Greatsword)',
            packId: 'core-pf1',
            atLevel: 1,
          },
          {
            id: 'feat-weapon-focus-greatsword',
            kind: 'feat' as const,
            label: 'Weapon Focus (Greatsword)',
            packId: 'core-pf1',
            atLevel: 1,
            prerequisites: ['prof-greatsword'],
            modifiers: [
              {
                label: 'Attack: Weapon Focus',
                value: 1,
                bonusType: 'untyped' as const,
                sourceId: 'feat-wf',
                sourceLabel: 'Weapon Focus (Greatsword)',
              },
            ],
          },
        ]
      : isMauve
        ? [
            {
              id: 'override-mauve-dd',
              kind: 'override' as const,
              label: 'Approved Override: Disable Device +12 (2 ranks)',
              packId: 'portfolio-grants',
              atLevel: 2,
            },
            {
              id: 'feat-weapon-finesse',
              kind: 'feat' as const,
              label: 'Weapon Finesse (Unchained)',
              packId: 'unchained-rogue',
              atLevel: 1,
              prerequisites: [`class-${actor.id}-lv1`],
            },
          ]
        : isQuinn
          ? [
              {
                id: 'override-quinn-univ',
                kind: 'override' as const,
                label: 'Approved Override: Universalist School (0 opposition, 7/day Hand of the Apprentice)',
                packId: 'portfolio-grants',
                atLevel: 1,
              },
            ]
          : [
              {
                id: `prof-${actor.id}`,
                kind: 'class-level' as const,
                label: 'Core Class Proficiencies',
                packId: 'core-pf1',
                atLevel: 1,
              },
              {
                id: `feat-primary-${actor.id}`,
                kind: 'feat' as const,
                label: actor.feats?.[0] ?? 'Toughness',
                packId: 'core-pf1',
                atLevel: 1,
                prerequisites: [`prof-${actor.id}`],
              },
            ]),
  ];

  const armorBonus = Math.max(0, actor.ac - (actor.touch ?? 10));
  const equipment: CharacterBuildDocument['equipment'] = [
    ...(armorBonus > 0
      ? [
          {
            id: `eq-armor-${actor.id}`,
            name: isNuim ? 'Masterwork Breastplate' : isMauve ? 'Masterwork Chain Shirt' : 'Equipped Armor',
            slot: 'armor' as const,
            equipped: true,
            massHundredthsLb: isNuim ? 3000 : 2500,
            modifiers: [
              {
                label: 'AC: Equipped Armor',
                value: armorBonus,
                bonusType: 'armor' as const,
                sourceId: `eq-armor-${actor.id}`,
                sourceLabel: 'Armor',
              },
            ],
          },
        ]
      : []),
    {
      id: `eq-pack-${actor.id}`,
      name: 'Adventurer Pack & Supplies',
      slot: 'carried',
      equipped: true,
      massHundredthsLb: Math.max(0, (actor.currentLoadHundredthsLb ?? 3500) - (armorBonus > 0 ? 2500 : 0)),
    },
  ];

  const temporaryEffects: CharacterBuildDocument['temporaryEffects'] = [
    {
      id: `eff-shield-faith-${actor.id}`,
      label: 'Shield of Faith +2 (Sample Buff)',
      sourceActorId: 'sonya',
      startRound: 1,
      durationRounds: 20,
      expiresOnSourceTurn: true,
      expired: true,
      modifiers: [
        {
          label: 'AC: Shield of Faith',
          value: 2,
          bonusType: 'deflection',
          sourceId: 'spell-shield-of-faith',
          sourceLabel: 'Shield of Faith',
        },
      ],
    },
  ];

  const baseDexMod = Math.floor((scores.Dexterity - 10) / 2);
  const baseConMod = Math.floor((scores.Constitution - 10) / 2);
  const baseWisMod = Math.floor((scores.Wisdom - 10) / 2);

  return {
    schemaVersion: 1,
    id: actor.id,
    name: actor.name,
    role: actor.role,
    controller: actor.controller,
    level: actor.level,
    xp: actor.xp,
    className: actor.className,
    baseScores: scores,
    baseBab: actor.className.includes('Paladin') || actor.className.includes('Ranger') ? actor.level : Math.floor((actor.level * 3) / 4),
    baseSaves: {
      Fort: actor.saves.Fort - baseConMod,
      Ref: actor.saves.Ref - baseDexMod,
      Will: actor.saves.Will - baseWisMod,
    },
    baseMaxHp: actor.maxHp,
    currentHp: actor.hp,
    choices,
    equipment,
    temporaryEffects,
    approvedOverrides: actor.overrides ? [...actor.overrides] : [],
  };
}
