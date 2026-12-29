import {
  type BridgeExportPacket,
  type PrivateCampaignState,
  type PublicCampaignView,
} from '@lanternfall/contracts';

/**
 * Compiles a strictly player-safe context packet for the Antigravity Prompt GM Bridge.
 * Never accepts or includes PrivateCampaignState, GM truths, hidden observer identities, or raw save files.
 */
export function buildBridgeExportPacket(
  publicView: PublicCampaignView,
  playerIntent: string,
): BridgeExportPacket {
  return {
    schemaVersion: 1,
    scope: 'player-safe-only',
    campaignId: publicView.campaignId,
    branchId: publicView.branchId,
    baseRevision: publicView.revision,
    sceneTitle: publicView.sceneTitle,
    sceneText: publicView.sceneText,
    elapsedSeconds: publicView.elapsedSeconds,
    party: publicView.party.map((actor) => ({
      id: actor.id,
      name: actor.name,
      role: actor.role,
      className: actor.className,
      level: actor.level,
      hp: actor.hp,
      maxHp: actor.maxHp,
    })),
    pendingRoll: publicView.pendingRoll,
    recentJournal: publicView.journal.slice(-6),
    playerIntent: playerIntent.trim() || 'Continue the current scene based on player agency.',
    instructions:
      'Act as the Lanternfall GM for this player-safe snapshot. Return a JSON object matching apply-bridge-reply data: { narration, nextPrompt, companionSpeech?, elapsedSecondsDelta?, pendingRoll?, receipts?, sourceLabel }. Never decide the human hero\'s actions or invent physical die faces.',
  };
}

/**
 * Scans any public JSON payload for accidental leaks of private truths or hidden observer identities.
 */
export function detectPrivateLeak(
  publicPayload: unknown,
  privateState: PrivateCampaignState,
): readonly string[] {
  const serialized = JSON.stringify(publicPayload).toLowerCase();
  const leaks: string[] = [];

  for (const truth of privateState.truths) {
    const phrase = truth.statement.trim().toLowerCase();
    if (phrase.length >= 8 && serialized.includes(phrase)) {
      leaks.push(`truth:${truth.id}`);
    }
  }

  for (const observer of Object.values(privateState.hiddenObservers)) {
    const identity = observer.trueIdentity.trim().toLowerCase();
    if (identity.length >= 5 && serialized.includes(identity)) {
      leaks.push(`observer:${observer.id}`);
    }
  }

  const handoff = privateState.handoff.trim().toLowerCase();
  if (handoff.length >= 12 && serialized.includes(handoff)) {
    leaks.push('private:handoff');
  }

  return leaks;
}
