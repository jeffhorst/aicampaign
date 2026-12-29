import type { CapabilityReport } from '@lanternfall/contracts';

export interface CapabilityOptions {
  readonly bindHost: string;
  readonly lanEnabled: boolean;
  readonly cloudEnabled: boolean;
  readonly dailyLimitCents: number;
  readonly monthlyLimitCents: number;
  readonly localModelConfigured: boolean;
}

export function buildCapabilityReport(options: CapabilityOptions): CapabilityReport {
  return {
    bindHost: options.bindHost,
    lanEnabled: options.lanEnabled,
    cloudEnabled: options.cloudEnabled,
    dailyLimitCents: options.dailyLimitCents,
    monthlyLimitCents: options.monthlyLimitCents,
    activeGmMode: options.localModelConfigured ? 'local-model' : 'prompt-bridge',
    capabilities: [
      {
        id: 'sqlite-ledger',
        label: 'Local SQLite Event & Snapshot Ledger',
        status: 'available',
        costGate: 'Free (local)',
        fallback: 'None required',
        detail: 'Node built-in SQLite with foreign keys, WAL mode, idempotent command receipts, and online backup.',
      },
      {
        id: 'prompt-bridge',
        label: 'Antigravity GM Bridge (Primary)',
        status: 'available',
        costGate: 'Uses your Antigravity session ($0 extra API)',
        fallback: 'Scripted local sample',
        detail: 'One-click player-safe prompt copy, fenced JSON reply import, and local/bridge/ outbox-inbox sync.',
      },
      {
        id: 'scripted-sample',
        label: 'Scripted Branching Local Sample',
        status: 'available',
        costGate: 'Free (local)',
        fallback: 'Antigravity GM Bridge',
        detail: 'Deterministic local scenario (The Sunken Lockhouse) and opt-in Daystar opening loader.',
      },
      {
        id: 'local-model',
        label: 'Local Inference Model Adapter',
        status: options.localModelConfigured ? 'available' : 'unavailable',
        costGate: 'Free (local hardware)',
        fallback: 'Prompt GM Bridge or Scripted Sample',
        detail: options.localModelConfigured
          ? 'Configured local inference runtime available.'
          : 'No local model runtime (Ollama/llama.cpp) configured on this host.',
      },
      {
        id: 'cloud-model',
        label: 'External Cloud Model API',
        status: options.cloudEnabled ? 'available' : 'disabled-by-policy',
        costGate: `Daily ${options.dailyLimitCents}c / Monthly ${options.monthlyLimitCents}c`,
        fallback: 'Local mode only',
        detail: 'Disabled by default (zero budget, zero external transmission).',
      },
      {
        id: 'physical-dice-manual',
        label: 'Physical Dice (Manual Face Entry)',
        status: 'available',
        costGate: 'Free (local)',
        fallback: 'Always available',
        detail: 'Roll real physical dice at your desk and enter raw faces; server validates sides and shows complete math.',
      },
      {
        id: 'dice-camera',
        label: 'Webcam Polyhedral Recognition',
        status: 'unavailable',
        costGate: 'Free (local vision worker)',
        fallback: 'Manual physical face entry',
        detail: 'Deferred to Phases 04 & 14; OpenCV not installed in current host Python environment.',
      },
    ],
  };
}
