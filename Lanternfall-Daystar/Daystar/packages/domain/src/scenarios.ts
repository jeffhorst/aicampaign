import {
  type ActorSheetPublic,
  type CampaignSnapshot,
  type InventoryLot,
  type PrivateCampaignState,
  type PublicCampaignView,
  type SuggestedApproach,
} from '@lanternfall/contracts';
import { RULES_VERSION } from '@lanternfall/pf1';

export const SUNKEN_LOCKHOUSE_APPROACHES_OPENING: readonly SuggestedApproach[] = [
  {
    id: 'muffle-grate',
    label: 'Muffle the grate chain (Stealth)',
    hint: 'Wrap the loose chain with the burlap rag on the sill and ease the grate open.',
    sampleText: 'I wrap the chain with the burlap rag and ease the grate up quietly.',
  },
  {
    id: 'pry-winch',
    label: 'Force the winch ratchet (Strength)',
    hint: 'Wedge the rusted crowbar into the winch housing and heave the sluice open.',
    sampleText: 'I wedge the crowbar into the winch ratchet and pry the sluice gate open.',
  },
  {
    id: 'parley-ferryman',
    label: 'Hail the ferryman (Diplomacy)',
    hint: 'Step into the lantern light with open hands and ask the hooded ferryman for passage.',
    sampleText: 'I step into the lantern light and hail the ferryman to ask for passage.',
  },
  {
    id: 'tamsin-cover',
    label: 'Ask Tamsin to hold the towpath door',
    hint: 'Direct your loyal companion Tamsin to watch the side door while you move.',
    sampleText: 'Tamsin, hold the towpath door and signal if the lantern moves.',
  },
];

export const SUNKEN_LOCKHOUSE_APPROACHES_GALLERY: readonly SuggestedApproach[] = [
  {
    id: 'inspect-dispatch',
    label: 'Inspect the sealed dispatch box (Perception)',
    hint: 'Check the brass latches for traps or markings before touching the lock.',
    sampleText: 'I crouch beside the dispatch box and inspect the latches carefully.',
  },
  {
    id: 'cross-arch',
    label: 'Cross the wet stone arch (Acrobatics)',
    hint: 'Balance across the slick narrow spillway to reach the far gallery alcove.',
    sampleText: 'I test my footing and cross the slick stone arch toward the far alcove.',
  },
  {
    id: 'signal-tamsin',
    label: 'Wave Tamsin down with a hooded lamp',
    hint: 'Bring your companion into the gallery to examine the markings together.',
    sampleText: 'I shade the lantern and wave Tamsin down into the lockhouse gallery.',
  },
];

export function createSunkenLockhouseSnapshot(options: {
  readonly campaignId: string;
  readonly branchId: string;
  readonly title?: string;
  readonly heroName?: string;
}): CampaignSnapshot {
  const heroName = (options.heroName?.trim() || 'Rowan').slice(0, 60);
  const title = (options.title?.trim() || 'The Sunken Lockhouse').slice(0, 100);

  const hero: ActorSheetPublic = {
    id: 'hero',
    role: 'hero',
    name: heroName,
    controller: 'human',
    className: 'Ranger',
    ancestry: 'Human',
    level: 2,
    hp: 22,
    maxHp: 22,
    xp: 2000,
    ac: 16,
    touch: 13,
    flatFooted: 13,
    saves: { Fort: 5, Ref: 6, Will: 2 },
    speedFeet: 30,
    armorPenalty: -1,
    scores: {
      Strength: 16,
      Dexterity: 16,
      Constitution: 14,
      Intelligence: 12,
      Wisdom: 14,
      Charisma: 12,
    },
    skills: {
      Acrobatics: { ranks: 2, total: 5, trainedOnly: false, conditional: '' },
      Climb: { ranks: 2, total: 7, trainedOnly: false, conditional: '' },
      Diplomacy: { ranks: 1, total: 3, trainedOnly: false, conditional: '' },
      Perception: { ranks: 2, total: 7, trainedOnly: false, conditional: '' },
      Stealth: { ranks: 2, total: 5, trainedOnly: false, conditional: '+2 with muffled chain' },
      Survival: { ranks: 2, total: 7, trainedOnly: false, conditional: '' },
    },
    attacks: [
      { name: 'Longsword', attack: '+5', damage: '1d8+3', crit: '19-20/x2', equipped: 'mainhand' },
      { name: 'Shortbow', attack: '+5', damage: '1d6', crit: 'x3' },
    ],
    conditions: [],
    uses: {},
    currentLoadHundredthsLb: 4800,
  };

  const companion: ActorSheetPublic = {
    id: 'tamsin',
    role: 'ally',
    name: 'Tamsin Reed',
    controller: 'AI',
    className: 'Alchemist',
    ancestry: 'Half-Elf',
    level: 2,
    hp: 16,
    maxHp: 16,
    xp: 2000,
    ac: 15,
    touch: 12,
    flatFooted: 13,
    saves: { Fort: 4, Ref: 5, Will: 2 },
    speedFeet: 30,
    skills: {
      'Disable Device': { ranks: 2, total: 8, trainedOnly: true, conditional: '' },
      'Knowledge (arcana)': { ranks: 2, total: 8, trainedOnly: true, conditional: '' },
      Perception: { ranks: 2, total: 6, trainedOnly: false, conditional: '' },
      Stealth: { ranks: 1, total: 4, trainedOnly: false, conditional: '' },
    },
    conditions: [],
    uses: {
      'Mutagen (1/day)': { left: 1, max: 1, refresh: 'daily' },
      'Bombs (5/day)': { left: 5, max: 5, refresh: 'daily' },
    },
    limits: ['Will not harm unarmed innocents or bystanders without imminent lethal threat.'],
    voiceStyle: 'Dry, observant, practical; speaks concisely when rain is soaking her satchel.',
    currentLoadHundredthsLb: 3400,
  };

  const lots: InventoryLot[] = [
    { id: 'hero-lantern', owner: 'hero', count: 1, unit: 'Hooded lantern', massHundredthsLbEach: 200 },
    { id: 'hero-oil', owner: 'hero', count: 3, unit: 'Flask of oil', massHundredthsLbEach: 100 },
    { id: 'hero-rope', owner: 'hero', count: 1, unit: 'Silk rope (50 ft)', massHundredthsLbEach: 500 },
    { id: 'hero-rations', owner: 'hero', count: 5, unit: 'Trail rations', massHundredthsLbEach: 100 },
    { id: 'hero-gp', owner: 'hero', count: 25, unit: 'gp', massHundredthsLbEach: 2 },
    { id: 'tamsin-kit', owner: 'tamsin', count: 1, unit: 'Alchemist kit', massHundredthsLbEach: 500 },
  ];

  const openingText =
    'Cold river drizzle curtains the sunken lockhouse outside Oakhaven. Below the towpath, a brass sluice grate hangs half-wedged on a loose chain; a folded burlap rag lies on the wet stone sill, and a rusted crowbar leans against the winch housing. Up on the timber pier, a hooded ferryman trims a storm lantern while watching the bend. Tamsin keeps her satchel under her cloak beside you: "Three ways in, ' +
    heroName +
    '. Quiet through the grate, loud at the winch, or straight into the lantern light."';

  const publicView: PublicCampaignView = {
    campaignId: options.campaignId,
    title,
    branchId: options.branchId,
    revision: 0,
    rulesVersion: RULES_VERSION,
    scenarioId: 'sunken-lockhouse',
    gmMode: 'scripted-sample',
    paused: false,
    sessionNumber: 1,
    sceneId: 'scene-lockhouse-approach',
    sceneTitle: 'The Sunken Lockhouse · Towpath Approach',
    sceneText: openingText,
    nextPrompt:
      'Ask a hypothetical question (no state change), declare your action, give Tamsin an order, or open the Prompt GM Bridge.',
    elapsedSeconds: 0,
    party: [hero, companion],
    lots,
    pendingRoll: null,
    receipts: [],
    journal: [
      {
        id: 'j-0',
        revision: 0,
        atSeconds: 0,
        kind: 'narration',
        mode: 'scripted-sample',
        text: openingText,
      },
    ],
    feedback: {
      brevity: 'standard',
      scope: 'session',
      note: '',
      updatedAtRevision: 0,
    },
    approaches: SUNKEN_LOCKHOUSE_APPROACHES_OPENING,
    mediaHandles: {},
  };

  const privateState: PrivateCampaignState = {
    truths: [
      {
        id: 'truth-ledger',
        statement: 'Ferryman Hal holds a forged river-toll ledger sealed inside the brass dispatch box for Factor Brev.',
        actor: 'ferryman-hal',
        location: 'scene-lockhouse-gallery',
        revealedTo: [],
      },
      {
        id: 'truth-latch-needle',
        statement: 'The right latch on the dispatch box hides a dull alarm bell wire, not poison.',
        location: 'scene-lockhouse-gallery',
        revealedTo: [],
      },
    ],
    clocks: [
      { id: 'clock-patrol', label: 'River watch barge sweep', progress: 0, max: 4 },
    ],
    threads: [
      { id: 'thread-lockhouse', label: 'Recover the missing toll manifests from Oakhaven Lock', status: 'active' },
    ],
    awards: [],
    handoff: 'Opening beat at Oakhaven Lockhouse. Wait for player intent or hypothetical preview.',
    actorBeliefs: {
      tamsin: [
        {
          id: 'belief-tamsin-1',
          source: 'direct-observation',
          atSeconds: 0,
          statement: 'A hooded ferryman is tending a storm lantern on the pier; the grate bolts look loose.',
          certainty: 'witnessed',
        },
      ],
    },
    hiddenObservers: {
      'observer-pier': {
        id: 'observer-pier',
        neutralLabel: 'Unrevealed Observer #1',
        trueIdentity: 'Ferryman Hal (Guild Lookout)',
        perceptionModifier: 4,
      },
    },
    flags: {
      grateOpened: false,
      alarmRaised: false,
      ferrymanParleyed: false,
    },
  };

  return { publicView, privateState };
}

export interface DaystarProfileData {
  readonly party: readonly ActorSheetPublic[];
  readonly lots: readonly InventoryLot[];
  readonly mediaHandles: Readonly<Record<string, string>>;
}

export const DAYSTAR_OPENING_APPROACHES: readonly SuggestedApproach[] = [
  {
    id: 'daystar-survey',
    label: 'Survey the road and river crossing (Perception)',
    hint: 'Scan the Bellwater verge, travelers, and sightlines before setting pace.',
    sampleText: 'I pause at the edge of the yard and survey the road, tree line, and river crossing.',
  },
  {
    id: 'daystar-huddle',
    label: 'Check gear and watch order with the company',
    hint: 'Speak with Mauve, Quinn, and Sonya about marching order and readiness.',
    sampleText: 'I check in with Mauve, Quinn, and Sonya on our marching order and supplies.',
  },
  {
    id: 'daystar-bridge',
    label: 'Hand off to the Antigravity Prompt GM',
    hint: 'Export the player-safe opening packet to play the full unscripted Daystar campaign.',
    sampleText: 'I ready my greatsword strap and prepare to step out onto the Bellwater road.',
  },
];

export function createDaystarOpeningSnapshot(options: {
  readonly campaignId: string;
  readonly branchId: string;
  readonly title?: string;
  readonly profile: DaystarProfileData;
}): CampaignSnapshot {
  const title = (options.title?.trim() || 'The Swallows of Bellwater · Opening Profile').slice(0, 100);
  const openingText =
    'Morning light breaks thin and cool across Bellwater. All four members of your company stand ready at level 2 (2,000 XP): you—Nuim Daystar (Paladin)—with your sister Mauve Half-Blooded (Unchained Rogue, Disable Device +12), your oldest friend Quinn Cooper (Universalist Wizard, seven daily Hand of the Apprentice uses), and Sonya of Sarenrae (Cleric). You control Nuim alone; Mauve, Quinn, and Sonya act as loyal autonomous companions.';

  const publicView: PublicCampaignView = {
    campaignId: options.campaignId,
    title,
    branchId: options.branchId,
    revision: 0,
    rulesVersion: RULES_VERSION,
    scenarioId: 'daystar-opening',
    gmMode: 'scripted-sample',
    paused: false,
    sessionNumber: 1,
    sceneId: 'scene-daystar-opening',
    sceneTitle: 'Bellwater · Company Ready',
    sceneText: openingText,
    nextPrompt:
      'Nuim has the floor. Ask a hypothetical question, declare your opening action, or use the Prompt GM Bridge for unscripted Antigravity play.',
    elapsedSeconds: 0,
    party: options.profile.party,
    lots: options.profile.lots,
    pendingRoll: null,
    receipts: [],
    journal: [
      {
        id: 'j-0',
        revision: 0,
        atSeconds: 0,
        kind: 'narration',
        mode: 'scripted-sample',
        text: openingText,
      },
    ],
    feedback: {
      brevity: 'standard',
      scope: 'session',
      note: '',
      updatedAtRevision: 0,
    },
    approaches: DAYSTAR_OPENING_APPROACHES,
    mediaHandles: options.profile.mediaHandles,
  };

  const privateState: PrivateCampaignState = {
    truths: [
      {
        id: 'daystar-profile-boundary',
        statement: 'Local profile initialized from public player sheets only; live campaign secrets remain outside browser scope.',
        revealedTo: [],
      },
    ],
    clocks: [],
    threads: [
      { id: 'thread-bellwater-opening', label: 'Opening session with the Swallows of Bellwater', status: 'active' },
    ],
    awards: [],
    handoff: 'Daystar local opt-in opening loaded. Awaiting Nuim declaration or Antigravity Prompt GM handoff.',
    actorBeliefs: {
      mauve: [
        {
          id: 'belief-mauve-0',
          source: 'party-history',
          atSeconds: 0,
          statement: 'Nuim is my younger brother; my lockpicks and Disable Device training are packed and ready.',
          certainty: 'witnessed',
        },
      ],
      quinn: [
        {
          id: 'belief-quinn-0',
          source: 'party-history',
          atSeconds: 0,
          statement: 'My spellbook holds nine level-1 spells; Universalist focus keeps every school open.',
          certainty: 'witnessed',
        },
      ],
      sonya: [
        {
          id: 'belief-sonya-0',
          source: 'party-history',
          atSeconds: 0,
          statement: 'Bless, Protection from Evil, Shield of Faith, and Sun Metal are prepared for the road.',
          certainty: 'witnessed',
        },
      ],
    },
    hiddenObservers: {},
    flags: {
      daystarProfile: true,
    },
  };

  return { publicView, privateState };
}
