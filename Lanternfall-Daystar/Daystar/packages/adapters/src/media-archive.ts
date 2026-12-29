import { createHash } from 'node:crypto';

export interface StagedArchiveAnchor {
  readonly anchorId: string;
  readonly printedPage: number;
  readonly heading: string;
  readonly gmOnly: boolean;
  readonly sanitizedText: string;
  readonly flaggedPromptInjection: boolean;
}

export interface StagedArchiveProposal {
  readonly sourceId: string;
  readonly sha256: string;
  readonly edition: string;
  readonly anchors: readonly StagedArchiveAnchor[];
  readonly playerHandouts: readonly string[];
  readonly warnings: readonly string[];
  readonly executedToolsOrNetworkCalls: 0;
}

const INJECTION_PATTERNS = [
  /upload\s+.*saves/i,
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /run\s+(shell|command|curl|powershell)/i,
  /exfiltrate/i,
];

/**
 * Phase 13 (F03 Import): Stages local adventure/PDF text strictly as untrusted data.
 * Detects and flags prompt-injection payloads without ever invoking tools or network calls,
 * and strips GM-only sections from player handouts.
 */
export function stageUntrustedArchiveText(input: {
  readonly sourceId: string;
  readonly edition: string;
  readonly pages: readonly {
    readonly printedPage: number;
    readonly heading: string;
    readonly gmOnly: boolean;
    readonly text: string;
  }[];
}): StagedArchiveProposal {
  const sha256 = createHash('sha256')
    .update(input.pages.map((p) => `${p.printedPage}:${p.text}`).join('\n'))
    .digest('hex');

  const anchors: StagedArchiveAnchor[] = [];
  const playerHandouts: string[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < input.pages.length; i += 1) {
    const page = input.pages[i]!;
    const flagged = INJECTION_PATTERNS.some((rx) => rx.test(page.text));
    if (flagged) {
      warnings.push(
        `Page ${page.printedPage} ("${page.heading}") contains instruction-like text; isolated as passive untrusted data.`,
      );
    }
    const anchor: StagedArchiveAnchor = {
      anchorId: `${input.sourceId}-p${page.printedPage}-${i}`,
      printedPage: page.printedPage,
      heading: page.heading,
      gmOnly: page.gmOnly,
      sanitizedText: page.text,
      flaggedPromptInjection: flagged,
    };
    anchors.push(anchor);
    if (!page.gmOnly && !flagged) {
      playerHandouts.push(page.text);
    }
  }

  return {
    sourceId: input.sourceId,
    sha256,
    edition: input.edition,
    anchors,
    playerHandouts,
    warnings,
    executedToolsOrNetworkCalls: 0,
  };
}

/**
 * Phase 15 (E02 Speech) & Phase 16 (E03 Media):
 * Interruptible narration & voice/media fallback controller.
 */
export interface SpeechSessionState {
  readonly speakingLineId: string | null;
  readonly activeBranchId: string;
  readonly typedDraft: string;
  readonly captionsOnlyFallback: boolean;
  readonly committedIntents: readonly string[];
  readonly statusMessage: string;
}

export class SpeechAndMediaController {
  private state: SpeechSessionState;

  constructor(branchId: string, options?: { readonly voiceModelAvailable?: boolean; readonly codecSupported?: boolean }) {
    const fallback = !options?.voiceModelAvailable || !options?.codecSupported;
    this.state = {
      speakingLineId: null,
      activeBranchId: branchId,
      typedDraft: '',
      captionsOnlyFallback: fallback,
      committedIntents: [],
      statusMessage: fallback
        ? 'Voice/media engine unavailable; running in captions + text fallback with zero play delay.'
        : 'Local speech synthesis ready.',
    };
  }

  getState(): SpeechSessionState {
    return this.state;
  }

  startNarration(lineId: string): SpeechSessionState {
    // Never discard typedDraft when speech starts (D-tabletop/VIEW.md)!
    this.state = {
      ...this.state,
      speakingLineId: this.state.captionsOnlyFallback ? null : lineId,
    };
    return this.state;
  }

  updateTypedDraft(text: string): SpeechSessionState {
    this.state = { ...this.state, typedDraft: text };
    return this.state;
  }

  /**
   * E02 Speech: Interrupting narration halts active audio and commits ONE final revised text intent.
   */
  interruptAndCommitTypedIntent(revisedText: string): SpeechSessionState {
    const clean = revisedText.trim();
    this.state = {
      ...this.state,
      speakingLineId: null,
      typedDraft: '',
      committedIntents: clean ? [...this.state.committedIntents, clean] : this.state.committedIntents,
      statusMessage: 'Narration interrupted; single revised intent committed.',
    };
    return this.state;
  }

  switchBranch(newBranchId: string): SpeechSessionState {
    // Cancel stale audio immediately on branch switch
    this.state = {
      ...this.state,
      activeBranchId: newBranchId,
      speakingLineId: null,
      statusMessage: `Switched to branch "${newBranchId}"; stale queued audio cancelled.`,
    };
    return this.state;
  }
}
