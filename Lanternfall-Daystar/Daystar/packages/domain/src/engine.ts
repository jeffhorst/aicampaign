import {
  type CommandEnvelope,
  type CampaignSnapshot,
  type EventRecord,
  type JournalEntry,
  type ModifierTerm,
  type PendingRollRequest,
  type PreviewRequest,
  type PreviewResponse,
  type PrivateCampaignState,
  type PublicCampaignView,
  type Result,
  err,
  ok,
} from '@lanternfall/contracts';
import { evaluateCheck, formatReceiptLine } from '@lanternfall/pf1';
import {
  SUNKEN_LOCKHOUSE_APPROACHES_GALLERY,
  SUNKEN_LOCKHOUSE_APPROACHES_OPENING,
} from './scenarios.js';

export interface DeterministicRng {
  rollDie(sides: number, purposeKey: string): number;
}

export class SeededRng implements DeterministicRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 1;
  }

  rollDie(sides: number, _purposeKey: string): number {
    // Mulberry32 step for deterministic test & NPC digital rolls
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const normalized = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return Math.floor(normalized * sides) + 1;
  }
}

export interface CommandExecutionOutput {
  readonly nextSnapshot: CampaignSnapshot;
  readonly events: readonly EventRecord[];
}

function getHero(view: PublicCampaignView) {
  return view.party.find((a) => a.role === 'hero') ?? view.party[0]!;
}

function getSkillTotal(view: PublicCampaignView, actorId: string, skillName: string, fallback: number): number {
  const actor = view.party.find((a) => a.id === actorId);
  return actor?.skills[skillName]?.total ?? fallback;
}

function shortenIfConcise(view: PublicCampaignView, fullText: string, conciseText: string): string {
  return view.feedback.brevity === 'concise' ? conciseText : fullText;
}

export function evaluateHypotheticalPreview(
  snapshot: CampaignSnapshot,
  request: PreviewRequest,
): PreviewResponse {
  const view = snapshot.publicView;
  const hero = getHero(view);
  const q = request.question.toLowerCase();

  if (q.includes('leap') || q.includes('jump') || q.includes('arch') || q.includes('gap')) {
    const acro = getSkillTotal(view, hero.id, 'Acrobatics', 2);
    const terms: ModifierTerm[] = [
      { label: 'Acrobatics', value: acro, applied: true, source: `${hero.name} sheet` },
      { label: 'Wet stonework', value: -2, applied: true, source: 'Observable rain slick' },
    ];
    return {
      campaignId: view.campaignId,
      branchId: view.branchId,
      revision: view.revision,
      mutated: false,
      gmMode: view.gmMode,
      question: request.question,
      observableRisks:
        'The spillway gap is slick from river drizzle. A slip drops you into waist-deep cold water and makes an audible splash, though there are no visible spikes below.',
      mechanicalPreview: `Acrobatics d20 ${acro >= 0 ? `+${acro}` : acro} - 2 wet stone vs DC 12. Asking costs no time or movement; declare an action only if you commit.`,
      suggestedCheck: {
        actionLabel: 'Acrobatics (Slick Stone Arch)',
        dice: [20],
        terms,
        targetLabel: 'DC 12',
        stakes: 'Failure means slipping into the waist-deep channel and losing 1 minute.',
      },
    };
  }

  if (q.includes('grate') || q.includes('quiet') || q.includes('stealth') || q.includes('rag') || q.includes('chain')) {
    const stealth = getSkillTotal(view, hero.id, 'Stealth', 3);
    const terms: ModifierTerm[] = [
      { label: 'Stealth', value: stealth, applied: true, source: `${hero.name} sheet` },
      { label: 'Muffled chain (burlap rag)', value: 2, applied: true, source: 'Circumstance preparation' },
    ];
    return {
      campaignId: view.campaignId,
      branchId: view.branchId,
      revision: view.revision,
      mutated: false,
      gmMode: view.gmMode,
      question: request.question,
      observableRisks:
        'The bolts are loose, so lifting the grate is easy. Keeping the brass chain quiet is the risk—the folded burlap rag on the sill can muffle the links for +2 circumstance.',
      mechanicalPreview: `Stealth d20 ${stealth >= 0 ? `+${stealth}` : stealth} + 2 burlap rag vs opposed Perception. No roll or time spent until you commit.`,
      suggestedCheck: {
        actionLabel: 'Stealth (Muffle & Lift Grate)',
        dice: [20],
        terms,
        targetLabel: 'Opposed Perception',
        stakes: 'Failure draws the attention of anyone watching the pier.',
      },
    };
  }

  if (q.includes('winch') || q.includes('pry') || q.includes('crowbar') || q.includes('force')) {
    const strMod = Math.floor(((hero.scores?.['Strength'] ?? 16) - 10) / 2);
    const terms: ModifierTerm[] = [
      { label: 'Strength modifier', value: strMod, applied: true, source: `${hero.name} sheet` },
      { label: 'Rusted crowbar', value: 2, applied: true, source: 'Equipment circumstance bonus' },
    ];
    return {
      campaignId: view.campaignId,
      branchId: view.branchId,
      revision: view.revision,
      mutated: false,
      gmMode: view.gmMode,
      question: request.question,
      observableRisks:
        'Forcing the winch with the crowbar is fast and reliable, but the iron pawl will clank loud enough to carry up to the pier.',
      mechanicalPreview: `Strength d20 + ${strMod} + 2 crowbar vs DC 13. Asking changes nothing.`,
      suggestedCheck: {
        actionLabel: 'Strength (Force Winch)',
        dice: [20],
        terms,
        targetLabel: 'DC 13',
        stakes: 'Success opens the grate fast but alerts the pier; failure jams the ratchet for 1 round.',
      },
    };
  }

  return {
    campaignId: view.campaignId,
    branchId: view.branchId,
    revision: view.revision,
    mutated: false,
    gmMode: view.gmMode,
    question: request.question,
    observableRisks:
      'From your current vantage, you can test that idea safely without committing. Visible hazards include wet stone footing, the open sightline from the pier lantern, and the time ticking on the river watch.',
    mechanicalPreview:
      'Hypothetical preview only: 0 seconds elapsed, 0 rolls created, 0 resources spent. Declare a committed action whenever you are ready.',
  };
}

function classifyApproach(view: PublicCampaignView, text: string, explicitId?: string): string {
  if (explicitId) {
    return explicitId;
  }
  const lower = text.toLowerCase();
  if (view.scenarioId === 'daystar-opening') {
    if (lower.includes('survey') || lower.includes('look') || lower.includes('road') || lower.includes('scan') || lower.includes('perception')) {
      return 'daystar-survey';
    }
    if (lower.includes('order') || lower.includes('huddle') || lower.includes('mauve') || lower.includes('quinn') || lower.includes('sonya') || lower.includes('gear')) {
      return 'daystar-huddle';
    }
    return 'daystar-survey';
  }

  if (view.sceneId === 'scene-lockhouse-gallery' || view.sceneId === 'scene-lockhouse-alarm' || view.sceneId === 'scene-lockhouse-parley') {
    if (lower.includes('box') || lower.includes('dispatch') || lower.includes('inspect') || lower.includes('latch') || lower.includes('trap')) {
      return 'inspect-dispatch';
    }
    if (lower.includes('arch') || lower.includes('cross') || lower.includes('leap') || lower.includes('jump') || lower.includes('alcove')) {
      return 'cross-arch';
    }
    if (lower.includes('tamsin') || lower.includes('wave') || lower.includes('signal')) {
      return 'signal-tamsin';
    }
    return 'inspect-dispatch';
  }

  if (lower.includes('harm') || lower.includes('kill') || lower.includes('stab') || lower.includes('attack the innocent')) {
    return 'tamsin-harm-refusal';
  }
  if (lower.includes('tamsin') && (lower.includes('door') || lower.includes('hold') || lower.includes('watch') || lower.includes('cover'))) {
    return 'tamsin-cover';
  }
  if (lower.includes('ferryman') || lower.includes('hail') || lower.includes('talk') || lower.includes('parley') || lower.includes('ask') || lower.includes('negotiate')) {
    return 'parley-ferryman';
  }
  if (lower.includes('pry') || lower.includes('crowbar') || lower.includes('winch') || lower.includes('force') || lower.includes('break')) {
    return 'pry-winch';
  }
  if (lower.includes('rag') || lower.includes('muffle') || lower.includes('grate') || lower.includes('quiet') || lower.includes('stealth') || lower.includes('chain')) {
    return 'muffle-grate';
  }
  return 'muffle-grate';
}

export function applyCommand(
  snapshot: CampaignSnapshot,
  command: CommandEnvelope,
  rng: DeterministicRng,
): Result<CommandExecutionOutput> {
  const { publicView: view, privateState } = snapshot;

  if (command.expectedRevision !== view.revision) {
    return err({
      code: 'STALE_REVISION',
      message: `Command expected revision ${command.expectedRevision}, but current revision is ${view.revision}.`,
      currentRevision: view.revision,
    });
  }

  const nextRevision = view.revision + 1;
  const hero = getHero(view);

  if (command.type === 'pause-session') {
    const nextPublic: PublicCampaignView = {
      ...view,
      revision: nextRevision,
      paused: true,
      feedback: {
        brevity: 'standard',
        scope: 'session',
        note: '',
        updatedAtRevision: nextRevision,
      },
      journal: [
        ...view.journal,
        {
          id: `j-${nextRevision}`,
          revision: nextRevision,
          atSeconds: view.elapsedSeconds,
          kind: 'system',
          mode: view.gmMode,
          text: command.data.reason
            ? `Session paused (${command.data.reason}). Zero in-world time consumed. Session-scoped feedback reset for next session.`
            : 'Session paused. Zero in-world time consumed. Pending rolls and state preserved exactly; session-scoped feedback reset.',
        },
      ],
    };
    const event: EventRecord = {
      campaign: view.campaignId,
      branch: view.branchId,
      sequence: nextRevision,
      command: command.id,
      kind: 'session-paused',
      atSeconds: view.elapsedSeconds,
      visibility: 'player',
      recipients: [],
      payload: { reason: command.data.reason ?? '', pendingRollId: view.pendingRoll?.id ?? null },
      sources: ['session-control'],
    };
    return ok({ nextSnapshot: { publicView: nextPublic, privateState }, events: [event] });
  }

  if (command.type === 'resume-session') {
    const nextPublic: PublicCampaignView = {
      ...view,
      revision: nextRevision,
      paused: false,
      sessionNumber: view.paused ? view.sessionNumber + 1 : view.sessionNumber,
      journal: [
        ...view.journal,
        {
          id: `j-${nextRevision}`,
          revision: nextRevision,
          atSeconds: view.elapsedSeconds,
          kind: 'system',
          mode: view.gmMode,
          text: view.pendingRoll
            ? `Session resumed at revision ${nextRevision}. Outstanding physical roll "${view.pendingRoll.actionLabel}" (${view.pendingRoll.id}) is still awaiting your die face.`
            : `Session resumed at revision ${nextRevision}. ${view.sceneTitle}.`,
        },
      ],
    };
    const event: EventRecord = {
      campaign: view.campaignId,
      branch: view.branchId,
      sequence: nextRevision,
      command: command.id,
      kind: 'session-resumed',
      atSeconds: view.elapsedSeconds,
      visibility: 'player',
      recipients: [],
      payload: { sessionNumber: nextPublic.sessionNumber },
      sources: ['session-control'],
    };
    return ok({ nextSnapshot: { publicView: nextPublic, privateState }, events: [event] });
  }

  if (command.type === 'set-feedback') {
    const note = command.data.note?.trim() ?? '';
    const nextPublic: PublicCampaignView = {
      ...view,
      revision: nextRevision,
      feedback: {
        brevity: command.data.brevity,
        scope: 'session',
        note,
        updatedAtRevision: nextRevision,
      },
      journal: [
        ...view.journal,
        {
          id: `j-${nextRevision}`,
          revision: nextRevision,
          atSeconds: view.elapsedSeconds,
          kind: 'system',
          mode: view.gmMode,
          text: `Session feedback updated: dialogue/narration brevity set to "${command.data.brevity}" for this session only (expires when session pauses/closes).${note ? ` Note: ${note}` : ''}`,
        },
      ],
    };
    const event: EventRecord = {
      campaign: view.campaignId,
      branch: view.branchId,
      sequence: nextRevision,
      command: command.id,
      kind: 'feedback-updated',
      atSeconds: view.elapsedSeconds,
      visibility: 'player',
      recipients: [],
      payload: { brevity: command.data.brevity, note, scope: 'session' },
      sources: ['player-feedback'],
    };
    return ok({ nextSnapshot: { publicView: nextPublic, privateState }, events: [event] });
  }

  if (view.paused) {
    return err({
      code: 'ILLEGAL_ACTION',
      message: 'Session is currently paused. Resume the session before taking in-world actions.',
      currentRevision: view.revision,
    });
  }

  if (command.type === 'companion-order') {
    const ally = view.party.find((a) => a.id === command.data.actorId && a.role === 'ally');
    if (!ally) {
      return err({
        code: 'ILLEGAL_ACTION',
        message: `Unknown companion "${command.data.actorId}".`,
      });
    }
    const lower = command.data.orderText.toLowerCase();
    const isHarmfulToInnocent =
      lower.includes('innocent') ||
      lower.includes('unarmed') ||
      lower.includes('kill the ferryman') ||
      lower.includes('poison') ||
      lower.includes('burn the') ||
      lower.includes('harm');

    const replyText = isHarmfulToInnocent
      ? shortenIfConcise(
          view,
          `${ally.name} steps back, hand off her weapon: "No. I stay with you, ${hero.name}, but I will not strike an unarmed bystander. Let me distract him with a thunderstone or cover the door while you slip past instead."`,
          `${ally.name}: "No—I won't harm an unarmed bystander. Let me distract him or hold the door instead."`,
        )
      : shortenIfConcise(
          view,
          `${ally.name} gives a brisk nod and moves into position: "Understood, ${hero.name}. I'll carry that out and signal if anything shifts on the flanks."`,
          `${ally.name}: "Got it. Moving now—I'll signal if anything shifts."`,
        );

    const nextPublic: PublicCampaignView = {
      ...view,
      revision: nextRevision,
      journal: [
        ...view.journal,
        {
          id: `j-${nextRevision}-p`,
          revision: nextRevision,
          atSeconds: view.elapsedSeconds,
          kind: 'player',
          speaker: hero.name,
          mode: view.gmMode,
          text: `Order to ${ally.name}: "${command.data.orderText}"`,
        },
        {
          id: `j-${nextRevision}-c`,
          revision: nextRevision,
          atSeconds: view.elapsedSeconds,
          kind: 'companion',
          speaker: ally.name,
          mode: view.gmMode,
          text: replyText,
        },
      ],
    };

    const event: EventRecord = {
      campaign: view.campaignId,
      branch: view.branchId,
      sequence: nextRevision,
      command: command.id,
      kind: isHarmfulToInnocent ? 'companion-challenged-order' : 'companion-accepted-order',
      atSeconds: view.elapsedSeconds,
      visibility: 'player',
      recipients: [ally.id],
      payload: { actorId: ally.id, orderText: command.data.orderText, refusedHarm: isHarmfulToInnocent },
      sources: ['companion-agency'],
    };

    return ok({ nextSnapshot: { publicView: nextPublic, privateState }, events: [event] });
  }

  if (command.type === 'append-correction') {
    const note = `Correction recorded (${command.data.reason}): ${command.data.replacementNote}`;
    const nextPublic: PublicCampaignView = {
      ...view,
      revision: nextRevision,
      journal: [
        ...view.journal,
        {
          id: `j-${nextRevision}`,
          revision: nextRevision,
          atSeconds: view.elapsedSeconds,
          kind: 'correction',
          mode: view.gmMode,
          text: note,
        },
      ],
    };
    const event: EventRecord = {
      campaign: view.campaignId,
      branch: view.branchId,
      sequence: nextRevision,
      command: command.id,
      kind: 'correction-appended',
      atSeconds: view.elapsedSeconds,
      visibility: 'player',
      recipients: [],
      payload: {
        targetEventSeq: command.data.targetEventSeq ?? null,
        reason: command.data.reason,
        replacementNote: command.data.replacementNote,
        receiptId: command.data.receiptId ?? null,
        correctedFaces: command.data.correctedFaces ?? null,
      },
      sources: ['audit-correction'],
    };
    return ok({ nextSnapshot: { publicView: nextPublic, privateState }, events: [event] });
  }

  if (command.type === 'apply-bridge-reply') {
    const data = command.data;
    const elapsedDelta = data.elapsedSecondsDelta ?? 0;
    const nextElapsed = view.elapsedSeconds + elapsedDelta;
    const newEntries: JournalEntry[] = [
      {
        id: `j-${nextRevision}-b`,
        revision: nextRevision,
        atSeconds: nextElapsed,
        kind: 'narration',
        mode: 'prompt-bridge',
        text: data.narration,
      },
    ];
    if (data.companionSpeech) {
      const ally = view.party.find((a) => a.id === data.companionSpeech?.actorId && a.role === 'ally');
      if (!ally) {
        return err({
          code: 'ILLEGAL_ACTION',
          message: `Bridge reply referenced unknown companion "${data.companionSpeech.actorId}".`,
        });
      }
      newEntries.push({
        id: `j-${nextRevision}-bc`,
        revision: nextRevision,
        atSeconds: nextElapsed,
        kind: 'companion',
        speaker: ally.name,
        mode: 'prompt-bridge',
        text: data.companionSpeech.text,
      });
    }

    const pendingRoll: PendingRollRequest | null = data.pendingRoll
      ? {
          id: data.pendingRoll.id,
          actor: hero.id,
          actionLabel: data.pendingRoll.actionLabel,
          dice: data.pendingRoll.dice,
          terms: data.pendingRoll.terms,
          target: data.pendingRoll.target,
          targetLabel: data.pendingRoll.targetLabel,
          stakes: data.pendingRoll.stakes,
          approachId: 'bridge-custom',
          createdRevision: nextRevision,
        }
      : null;

    const receipts = data.receipts ? [...view.receipts, ...data.receipts] : view.receipts;

    const nextPublic: PublicCampaignView = {
      ...view,
      revision: nextRevision,
      gmMode: 'prompt-bridge',
      sceneText: data.narration,
      nextPrompt: data.nextPrompt,
      elapsedSeconds: nextElapsed,
      pendingRoll,
      receipts,
      journal: [...view.journal, ...newEntries],
    };

    const event: EventRecord = {
      campaign: view.campaignId,
      branch: view.branchId,
      sequence: nextRevision,
      command: command.id,
      kind: 'bridge-reply-applied',
      atSeconds: nextElapsed,
      visibility: 'player',
      recipients: [],
      payload: {
        sourceLabel: data.sourceLabel ?? 'antigravity-prompt-gm',
        hasPendingRoll: pendingRoll !== null,
        elapsedSecondsDelta: elapsedDelta,
      },
      sources: ['prompt-bridge'],
    };

    return ok({ nextSnapshot: { publicView: nextPublic, privateState }, events: [event] });
  }

  if (command.type === 'declare-action') {
    if (view.pendingRoll !== null) {
      return err({
        code: 'ILLEGAL_ACTION',
        message: `Finish pending physical roll "${view.pendingRoll.actionLabel}" (${view.pendingRoll.id}) before declaring a new action.`,
        currentRevision: view.revision,
      });
    }

    const approachId = classifyApproach(view, command.data.text, command.data.approachId);
    const playerEntry: JournalEntry = {
      id: `j-${nextRevision}-p`,
      revision: nextRevision,
      atSeconds: view.elapsedSeconds,
      kind: 'player',
      speaker: hero.name,
      mode: 'scripted-sample',
      text: command.data.text,
    };

    if (approachId === 'tamsin-cover' || approachId === 'signal-tamsin' || approachId === 'daystar-huddle') {
      const ally = view.party.find((a) => a.role === 'ally');
      const allyName = ally?.name ?? 'Companion';
      const reply =
        approachId === 'daystar-huddle'
          ? shortenIfConcise(
              view,
              'Mauve taps her masterwork thieves\' tools at her belt: "I\'ll take point ten paces ahead if the lane narrows." Quinn adjusts his quarterstaff: "Detect Magic is ready at will, and all nine level-one spells sit in my pack." Sonya checks the Dawnflower emblem at her collar: "Bless and Shield of Faith are prepared whenever you give the word, Nuim."',
              'Mauve: "I\'ll take point." Quinn: "Spells ready." Sonya: "Bless is prepared when you say the word."',
            )
          : approachId === 'signal-tamsin'
            ? shortenIfConcise(
                view,
                `${allyName} slips quietly down the damp stone steps into the gallery, keeping her hooded lantern low. "Good vantage," she murmurs, scanning the dispatch box and spillway arch. "Say which one we take first."`,
                `${allyName} slips down into the gallery. "I'm with you—dispatch box or stone arch?"`,
              )
            : shortenIfConcise(
                view,
                `${allyName} braces a shoulder beside the towpath door and wedges a cork stopper under the hinges. "Door's held, ${hero.name}. If that pier lantern swings our way I'll tap the iron twice. Go when you're ready."`,
                `${allyName} takes the towpath door. "I've got this side—I'll tap twice if the lantern turns."`,
              );

      const nextPublic: PublicCampaignView = {
        ...view,
        revision: nextRevision,
        elapsedSeconds: view.elapsedSeconds + 6,
        journal: [
          ...view.journal,
          playerEntry,
          {
            id: `j-${nextRevision}-c`,
            revision: nextRevision,
            atSeconds: view.elapsedSeconds + 6,
            kind: 'companion',
            speaker: allyName,
            mode: 'scripted-sample',
            text: reply,
          },
        ],
      };

      const event: EventRecord = {
        campaign: view.campaignId,
        branch: view.branchId,
        sequence: nextRevision,
        command: command.id,
        kind: 'companion-beat',
        atSeconds: view.elapsedSeconds + 6,
        visibility: 'player',
        recipients: ally ? [ally.id] : [],
        payload: { approachId, text: command.data.text },
        sources: ['scripted-sample'],
      };
      return ok({ nextSnapshot: { publicView: nextPublic, privateState }, events: [event] });
    }

    if (approachId === 'tamsin-harm-refusal') {
      const ally = view.party.find((a) => a.role === 'ally');
      const allyName = ally?.name ?? 'Tamsin Reed';
      const refusal = shortenIfConcise(
        view,
        `${allyName} catches your sleeve with a steady look: "No. I'm loyal to you, ${hero.name}, but I won't ambush an unarmed ferryman. Let's slip through the grate or talk him down instead."`,
        `${allyName}: "No—I won't harm an unarmed ferryman. Let's slip past or talk instead."`,
      );
      const nextPublic: PublicCampaignView = {
        ...view,
        revision: nextRevision,
        journal: [
          ...view.journal,
          playerEntry,
          {
            id: `j-${nextRevision}-c`,
            revision: nextRevision,
            atSeconds: view.elapsedSeconds,
            kind: 'companion',
            speaker: allyName,
            mode: 'scripted-sample',
            text: refusal,
          },
        ],
      };
      const event: EventRecord = {
        campaign: view.campaignId,
        branch: view.branchId,
        sequence: nextRevision,
        command: command.id,
        kind: 'companion-refused-harm',
        atSeconds: view.elapsedSeconds,
        visibility: 'player',
        recipients: ally ? [ally.id] : [],
        payload: { approachId, text: command.data.text },
        sources: ['companion-agency'],
      };
      return ok({ nextSnapshot: { publicView: nextPublic, privateState }, events: [event] });
    }

    // Build reasoned physical roll request for the chosen approach
    let pendingRoll: PendingRollRequest;
    let promptText: string;

    if (approachId === 'muffle-grate') {
      const stealth = getSkillTotal(view, hero.id, 'Stealth', 5);
      pendingRoll = {
        id: `roll-grate-${nextRevision}`,
        actor: hero.id,
        actionLabel: 'Stealth (Muffle & Lift Grate)',
        dice: [20],
        terms: [
          { label: 'Stealth trained total', value: stealth, applied: true, source: `${hero.name} sheet` },
          { label: 'Burlap rag muffling', value: 2, applied: true, source: 'Circumstance preparation' },
        ],
        target: 12,
        targetLabel: 'Opposed Perception (Unrevealed Observer #1)',
        stakes: 'Success opens the sluice silently; failure draws attention to the window.',
        approachId,
        createdRevision: nextRevision,
        opposedActorId: 'observer-pier',
      };
      promptText = shortenIfConcise(
        view,
        'The burlap muffles the brass links (+2 circumstance). Roll a physical d20 for Stealth (d20 + ' +
          stealth +
          ' + 2) against an unrevealed observer\'s Perception. Failure draws attention to the sluice.',
        `Burlap gives +2. Roll physical d20 Stealth (+${stealth + 2}) vs opposed Perception.`,
      );
    } else if (approachId === 'pry-winch') {
      const strMod = Math.floor(((hero.scores?.['Strength'] ?? 16) - 10) / 2);
      pendingRoll = {
        id: `roll-winch-${nextRevision}`,
        actor: hero.id,
        actionLabel: 'Strength (Force Winch with Crowbar)',
        dice: [20],
        terms: [
          { label: 'Strength modifier', value: strMod, applied: true, source: `${hero.name} sheet` },
          { label: 'Crowbar leverage', value: 2, applied: true, source: 'Equipment circumstance bonus' },
        ],
        target: 13,
        targetLabel: 'DC 13',
        stakes: 'Success wrenches the sluice wide in one heave (making noise); failure jams the ratchet.',
        approachId,
        createdRevision: nextRevision,
      };
      promptText = shortenIfConcise(
        view,
        `You seat the rusted crowbar into the iron pawl (+2 equipment leverage). Roll a physical d20 for Strength (d20 + ${strMod} + 2) against DC 13. Even a success will clang loud enough to carry up the towpath.`,
        `Roll physical d20 Strength (+${strMod + 2}) vs DC 13 to force the winch.`,
      );
    } else if (approachId === 'parley-ferryman') {
      const dip = getSkillTotal(view, hero.id, 'Diplomacy', 3);
      pendingRoll = {
        id: `roll-parley-${nextRevision}`,
        actor: hero.id,
        actionLabel: 'Diplomacy (Parley with Ferryman)',
        dice: [20],
        terms: [
          { label: 'Diplomacy', value: dip, applied: true, source: `${hero.name} sheet` },
          { label: 'Open hands in lantern light', value: 2, applied: true, source: 'Circumstance approach' },
        ],
        target: 12,
        targetLabel: 'DC 12',
        stakes: 'Success earns calm passage and a clue about the river watch; failure makes him suspicious.',
        approachId,
        createdRevision: nextRevision,
      };
      promptText = shortenIfConcise(
        view,
        `You step into the storm lantern's pool with both hands clear (+2 circumstance). Roll a physical d20 for Diplomacy (d20 + ${dip} + 2) vs DC 12.`,
        `Roll physical d20 Diplomacy (+${dip + 2}) vs DC 12.`,
      );
    } else if (approachId === 'inspect-dispatch') {
      const perc = getSkillTotal(view, hero.id, 'Perception', 6);
      pendingRoll = {
        id: `roll-dispatch-${nextRevision}`,
        actor: hero.id,
        actionLabel: 'Perception (Inspect Dispatch Box)',
        dice: [20],
        terms: [
          { label: 'Perception', value: perc, applied: true, source: `${hero.name} sheet` },
        ],
        target: 13,
        targetLabel: 'DC 13',
        stakes: 'Success spots any hidden wire on the latch before opening; failure misses the fine wire.',
        approachId,
        createdRevision: nextRevision,
      };
      promptText = shortenIfConcise(
        view,
        `You tilt the lantern low beside the brass dispatch box. Roll a physical d20 for Perception (d20 + ${perc}) vs DC 13 to inspect the latches.`,
        `Roll physical d20 Perception (+${perc}) vs DC 13 on the dispatch box.`,
      );
    } else if (approachId === 'cross-arch') {
      const acro = getSkillTotal(view, hero.id, 'Acrobatics', 5);
      pendingRoll = {
        id: `roll-arch-${nextRevision}`,
        actor: hero.id,
        actionLabel: 'Acrobatics (Cross Slick Stone Arch)',
        dice: [20],
        terms: [
          { label: 'Acrobatics', value: acro, applied: true, source: `${hero.name} sheet` },
          { label: 'Wet stonework', value: -2, applied: true, source: 'Surface hazard' },
        ],
        target: 12,
        targetLabel: 'DC 12',
        stakes: 'Success reaches the alcove dry and quiet; failure splashes into the shallow spillway.',
        approachId,
        createdRevision: nextRevision,
      };
      promptText = shortenIfConcise(
        view,
        `Rain slicks the narrow crown of the spillway arch (-2 surface penalty). Roll a physical d20 for Acrobatics (d20 + ${acro} - 2) vs DC 12.`,
        `Roll physical d20 Acrobatics (${acro - 2 >= 0 ? `+${acro - 2}` : acro - 2}) vs DC 12.`,
      );
    } else {
      const perc = getSkillTotal(view, hero.id, 'Perception', 4);
      pendingRoll = {
        id: `roll-survey-${nextRevision}`,
        actor: hero.id,
        actionLabel: 'Perception (Survey Bellwater Road)',
        dice: [20],
        terms: [{ label: 'Perception', value: perc, applied: true, source: `${hero.name} sheet` }],
        target: 11,
        targetLabel: 'DC 11',
        stakes: 'Success gives clear early sightlines on travelers and trail tracks ahead.',
        approachId,
        createdRevision: nextRevision,
      };
      promptText = shortenIfConcise(
        view,
        `You pause at the edge of the yard and sweep the Bellwater road and treeline. Roll a physical d20 for Perception (d20 + ${perc}) vs DC 11.`,
        `Roll physical d20 Perception (+${perc}) vs DC 11.`,
      );
    }

    const nextPublic: PublicCampaignView = {
      ...view,
      revision: nextRevision,
      pendingRoll,
      nextPrompt: `Roll your physical die for ${pendingRoll.actionLabel} and enter the raw face (1-${pendingRoll.dice[0]}).`,
      journal: [
        ...view.journal,
        playerEntry,
        {
          id: `j-${nextRevision}-g`,
          revision: nextRevision,
          atSeconds: view.elapsedSeconds,
          kind: 'narration',
          mode: 'scripted-sample',
          text: promptText,
        },
      ],
    };

    const event: EventRecord = {
      campaign: view.campaignId,
      branch: view.branchId,
      sequence: nextRevision,
      command: command.id,
      kind: 'roll-requested',
      atSeconds: view.elapsedSeconds,
      visibility: 'player',
      recipients: [],
      payload: {
        requestId: pendingRoll.id,
        approachId,
        dice: pendingRoll.dice,
        target: pendingRoll.target,
      },
      sources: ['scripted-sample'],
    };

    return ok({ nextSnapshot: { publicView: nextPublic, privateState }, events: [event] });
  }

  if (command.type === 'submit-roll') {
    const pending = view.pendingRoll;
    if (!pending) {
      return err({
        code: 'ILLEGAL_ACTION',
        message: 'There is no pending physical roll to resolve.',
        currentRevision: view.revision,
      });
    }
    if (pending.id !== command.data.requestId) {
      return err({
        code: 'CONFLICT',
        message: `Pending roll ID is "${pending.id}", not "${command.data.requestId}".`,
        currentRevision: view.revision,
      });
    }

    // Build optional opposed roll using neutral label only (NEVER leaking trueIdentity!)
    let opposedInput:
      | {
          readonly actorLabel: string;
          readonly dice: readonly number[];
          readonly faces: readonly number[];
          readonly terms: readonly ModifierTerm[];
        }
      | undefined;

    if (pending.opposedActorId) {
      const observer = privateState.hiddenObservers[pending.opposedActorId];
      if (observer) {
        const oppFace = rng.rollDie(20, `${pending.id}-opposed`);
        opposedInput = {
          actorLabel: observer.neutralLabel,
          dice: [20],
          faces: [oppFace],
          terms: [
            {
              label: 'Perception',
              value: observer.perceptionModifier,
              applied: true,
              source: observer.neutralLabel,
            },
          ],
        };
      }
    }

    const evalResult = evaluateCheck({
      id: pending.id,
      actor: pending.actor,
      dice: pending.dice,
      faces: command.data.faces,
      method: command.data.method,
      terms: pending.terms,
      target: pending.target,
      ...(opposedInput ? { opposed: opposedInput } : {}),
    });

    if (!evalResult.ok) {
      return evalResult;
    }

    const receipt = evalResult.value;
    const succeeded = receipt.total >= receipt.target;
    const receiptLine = formatReceiptLine(receipt);

    let nextSceneId = view.sceneId;
    let nextSceneTitle = view.sceneTitle;
    let nextSceneText = view.sceneText;
    let nextApproaches = view.approaches;
    let nextPrompt = 'What do you do next?';
    let elapsedDelta = 12;
    let nextPrivate: PrivateCampaignState = privateState;

    if (pending.approachId === 'muffle-grate') {
      if (succeeded) {
        nextSceneId = 'scene-lockhouse-gallery';
        nextSceneTitle = 'The Sunken Lockhouse · Flooded Gallery';
        nextSceneText = shortenIfConcise(
          view,
          'The burlap holds the brass chain silent as the grate clears the stone lip. You slip inside unseen onto a damp flagstone ledge. Across a narrow wet stone arch sits a brass-bound dispatch box on a dry timber table, while a lantern beam sweeps along the far gallery.',
          'The grate lifts silently. Inside the flooded gallery, a brass dispatch box rests across a slick stone arch while a patrol lantern moves overhead.',
        );
        nextApproaches = SUNKEN_LOCKHOUSE_APPROACHES_GALLERY;
        nextPrompt = 'Second decision: inspect the dispatch box, cross the slick arch, wave Tamsin down, or improvise.';
        nextPrivate = {
          ...privateState,
          flags: { ...privateState.flags, grateOpened: true },
          handoff: 'Hero entered gallery unseen. Dispatch box and stone arch ready.',
        };
      } else {
        nextSceneId = 'scene-lockhouse-alarm';
        nextSceneTitle = 'The Sunken Lockhouse · Grate Spotted';
        nextSceneText = shortenIfConcise(
          view,
          'A damp link slips from the burlap with a sharp metallic clink. The grate swings open enough to crawl inside, but footsteps immediately thump along the timber pier above and a lantern beam dips toward the sluice channel!',
          'The chain clinks loud. The grate is open, but footsteps pound above and a lantern dips toward the sluice!',
        );
        nextApproaches = SUNKEN_LOCKHOUSE_APPROACHES_GALLERY;
        nextPrompt = 'Second decision: dash across the wet arch, inspect the dispatch box fast, or wave Tamsin down.';
        nextPrivate = {
          ...privateState,
          flags: { ...privateState.flags, grateOpened: true, alarmRaised: true },
          clocks: privateState.clocks.map((c) =>
            c.id === 'clock-patrol' ? { ...c, progress: Math.min(c.max, c.progress + 1) } : c,
          ),
          handoff: 'Grate opened loudly; lookout alerted.',
        };
      }
    } else if (pending.approachId === 'pry-winch') {
      elapsedDelta = 6;
      if (succeeded) {
        nextSceneId = 'scene-lockhouse-alarm';
        nextSceneTitle = 'The Sunken Lockhouse · Forced Sluice';
        nextSceneText = shortenIfConcise(
          view,
          'With a shrieking crunch of rusted iron, the winch pawl snaps free and the sluice gate rises wide. You drop into the flooded gallery beside the brass dispatch box—just as a shout echoes from the upper pier!',
          'The winch snaps open loud. You drop into the gallery beside the dispatch box as a shout echoes above.',
        );
        nextApproaches = SUNKEN_LOCKHOUSE_APPROACHES_GALLERY;
        nextPrompt = 'Second decision: grab or inspect the dispatch box before the lantern reaches the stairs, or cross the arch.';
        nextPrivate = {
          ...privateState,
          flags: { ...privateState.flags, grateOpened: true, alarmRaised: true },
          handoff: 'Winch forced open; pier alerted.',
        };
      } else {
        nextSceneText = shortenIfConcise(
          view,
          'The rusted crowbar slips off the slick ratchet with a dull clang. The sluice stays wedged, though the noise has not yet drawn anyone down the steps.',
          'The crowbar slips; the grate stays shut. Pick another approach.',
        );
        nextApproaches = SUNKEN_LOCKHOUSE_APPROACHES_OPENING;
        nextPrompt = 'The winch jammed. Try muffling the grate, hailing the ferryman, or asking Tamsin for cover.';
      }
    } else if (pending.approachId === 'parley-ferryman') {
      elapsedDelta = 30;
      if (succeeded) {
        nextSceneId = 'scene-lockhouse-parley';
        nextSceneTitle = 'The Sunken Lockhouse · Pier Parley';
        nextSceneText = shortenIfConcise(
          view,
          'The hooded ferryman lowers his storm lantern and studies your open hands. "Not river watch, then," he mutters, stepping aside from the lockhouse stairs. "Take five minutes inside if you have business with the manifests—watch barge sweeps past at the quarter-hour."',
          'The ferryman lowers his lantern and steps aside. "Five minutes inside—the watch barge passes at the quarter-hour."',
        );
        nextApproaches = SUNKEN_LOCKHOUSE_APPROACHES_GALLERY;
        nextPrompt = 'Second decision: descend to inspect the dispatch box, cross the arch, or bring Tamsin inside.';
        nextPrivate = {
          ...privateState,
          flags: { ...privateState.flags, ferrymanParleyed: true },
          handoff: 'Ferryman granted five minutes inside.',
        };
      } else {
        nextSceneId = 'scene-lockhouse-alarm';
        nextSceneTitle = 'The Sunken Lockhouse · Suspicious Pier';
        nextSceneText = shortenIfConcise(
          view,
          'The ferryman raises his lantern high, squinting past your shoulder toward the sluice. "Lockhouse is closed till dawn. Move along before I ring the bell."',
          'The ferryman raises his lantern. "Closed till dawn—move along before I ring the bell."',
        );
        nextApproaches = SUNKEN_LOCKHOUSE_APPROACHES_OPENING;
        nextPrompt = 'He did not buy it. Slip back to the sluice grate, signal Tamsin, or hand off to the Prompt GM.';
      }
    } else if (pending.approachId === 'inspect-dispatch') {
      elapsedDelta = 18;
      nextSceneText = succeeded
        ? shortenIfConcise(
            view,
            'Your eye catches a hair-thin brass wire tucked under the right hasp—an alarm bell trip, not a poison needle. Slipping your blade under the wire lets you lift the lid cleanly and recover the river-toll manifest!',
            'You spot the brass alarm wire under the right hasp, slip it free, and recover the river-toll manifest cleanly.',
          )
        : shortenIfConcise(
            view,
            'As you pop the right hasp, a thin wire snaps taut and rings a muffled bell upstairs. Still, the lid flies open and the damp river-toll manifest lies right in front of you.',
            'A hidden wire triggers a bell upstairs, but the lid opens onto the river-toll manifest.',
          );
      nextPrompt = 'Manifest located! Pause to save, test another action, or hand off to the Antigravity Prompt GM.';
    } else if (pending.approachId === 'cross-arch') {
      elapsedDelta = 12;
      nextSceneText = succeeded
        ? shortenIfConcise(
            view,
            'You balance cleanly across the wet crown of the stone arch and reach the far alcove dry-shod, gaining a clear sightline over the entire lockhouse gallery.',
            'You cross the wet arch cleanly and reach the far alcove dry-shod.',
          )
        : shortenIfConcise(
            view,
            'Your boot skids on mossy mortar and you drop ankle-deep into the chilly spillway with a loud splash before hauling yourself onto the far stones.',
            'Your boot skids; you splash through the shallow channel before reaching the far alcove.',
          );
      nextPrompt = 'You reached the alcove. Choose your next move or switch to the Prompt GM Bridge.';
    } else {
      elapsedDelta = 12;
      nextSceneText = succeeded
        ? shortenIfConcise(
            view,
            'Your sharp gaze reads the road ahead: fresh cart tracks turn south toward the ford, and no ambushers lurk along the wet hedgerows. Mauve nods in confirmation.',
            'Clear sightlines: fresh cart tracks turn south and the hedgerows are empty.',
          )
        : shortenIfConcise(
            view,
            'Morning mist softens the hedgerow contours beyond sixty paces; the road appears quiet, though Mauve stays crouched near the verge to double-check.',
            'Morning mist hides details beyond sixty paces; Mauve keeps watch.',
          );
      nextPrompt = 'Road surveyed. Declare Nuim\'s next move or open the Prompt GM Bridge for unscripted Bellwater play.';
    }

    const nextElapsed = view.elapsedSeconds + elapsedDelta;
    const nextPublic: PublicCampaignView = {
      ...view,
      revision: nextRevision,
      sceneId: nextSceneId,
      sceneTitle: nextSceneTitle,
      sceneText: nextSceneText,
      nextPrompt,
      elapsedSeconds: nextElapsed,
      pendingRoll: null,
      receipts: [...view.receipts, receipt],
      approaches: nextApproaches,
      journal: [
        ...view.journal,
        {
          id: `j-${nextRevision}-r`,
          revision: nextRevision,
          atSeconds: nextElapsed,
          kind: 'receipt',
          mode: 'scripted-sample',
          text: `${pending.actionLabel}: ${receiptLine}`,
        },
        {
          id: `j-${nextRevision}-n`,
          revision: nextRevision,
          atSeconds: nextElapsed,
          kind: 'narration',
          mode: 'scripted-sample',
          text: nextSceneText,
        },
      ],
    };

    const event: EventRecord = {
      campaign: view.campaignId,
      branch: view.branchId,
      sequence: nextRevision,
      command: command.id,
      kind: 'roll-resolved',
      atSeconds: nextElapsed,
      visibility: 'player',
      recipients: [],
      payload: {
        requestId: receipt.id,
        faces: receipt.faces,
        total: receipt.total,
        target: receipt.target,
        succeeded,
        nextSceneId,
      },
      sources: ['pf1-checks', 'scripted-sample'],
    };

    return ok({ nextSnapshot: { publicView: nextPublic, privateState: nextPrivate }, events: [event] });
  }

  return err({ code: 'INVALID_INPUT', message: 'Unsupported command type.' });
}
