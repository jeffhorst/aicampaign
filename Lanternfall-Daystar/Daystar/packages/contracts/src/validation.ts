import { Ajv2020 } from 'ajv/dist/2020.js';
import type { ValidateFunction } from 'ajv';
import {
  IDENTIFIER_PATTERN,
  type CommandEnvelope,
  type CreateCampaignRequest,
  type PreviewRequest,
  type Result,
  ok,
  err,
} from './types.js';

const ajv = new Ajv2020({ allErrors: true, strict: false });

const IDENT = { type: 'string', pattern: IDENTIFIER_PATTERN.source } as const;

const MODIFIER_TERM_SCHEMA = {
  type: 'object',
  properties: {
    label: { type: 'string', minLength: 1, maxLength: 120 },
    value: { type: 'integer', minimum: -100, maximum: 100 },
    applied: { type: 'boolean' },
    source: { type: 'string', minLength: 1, maxLength: 160 },
  },
  required: ['label', 'value', 'applied', 'source'],
  additionalProperties: false,
} as const;

const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    id: IDENT,
    actor: IDENT,
    dice: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'integer', minimum: 2, maximum: 100 } },
    faces: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'integer', minimum: 1, maximum: 100 } },
    method: { enum: ['camera', 'manual', 'digital', 'fixed'] },
    terms: { type: 'array', items: MODIFIER_TERM_SCHEMA },
    target: { type: 'integer', minimum: -50, maximum: 200 },
    total: { type: 'integer', minimum: -100, maximum: 500 },
    outcome: { type: 'string', minLength: 1, maxLength: 200 },
  },
  required: ['id', 'actor', 'dice', 'faces', 'method', 'terms', 'target', 'total', 'outcome'],
  additionalProperties: false,
} as const;

const CREATE_CAMPAIGN_SCHEMA = {
  type: 'object',
  properties: {
    id: IDENT,
    title: { type: 'string', minLength: 1, maxLength: 100 },
    heroName: { type: 'string', minLength: 1, maxLength: 60 },
    templateId: { enum: ['sunken-lockhouse', 'daystar-opening'] },
    packIds: { type: 'array', items: IDENT, maxItems: 20 },
  },
  required: ['templateId'],
  additionalProperties: false,
} as const;

const PREVIEW_SCHEMA = {
  type: 'object',
  properties: {
    kind: { const: 'hypothetical' },
    question: { type: 'string', minLength: 1, maxLength: 500 },
  },
  required: ['kind', 'question'],
  additionalProperties: false,
} as const;

const COMMAND_ENVELOPE_SCHEMA = {
  type: 'object',
  properties: {
    id: IDENT,
    expectedRevision: { type: 'integer', minimum: 0 },
    type: {
      enum: [
        'declare-action',
        'submit-roll',
        'pause-session',
        'resume-session',
        'set-feedback',
        'apply-bridge-reply',
        'append-correction',
        'companion-order',
      ],
    },
    data: { type: 'object' },
  },
  required: ['id', 'expectedRevision', 'type', 'data'],
  additionalProperties: false,
  allOf: [
    {
      if: { properties: { type: { const: 'declare-action' } } },
      then: {
        properties: {
          data: {
            type: 'object',
            properties: {
              text: { type: 'string', minLength: 1, maxLength: 1000 },
              approachId: IDENT,
            },
            required: ['text'],
            additionalProperties: false,
          },
        },
      },
    },
    {
      if: { properties: { type: { const: 'submit-roll' } } },
      then: {
        properties: {
          data: {
            type: 'object',
            properties: {
              requestId: IDENT,
              faces: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'integer', minimum: 1, maximum: 100 } },
              method: { enum: ['camera', 'manual', 'digital', 'fixed'] },
            },
            required: ['requestId', 'faces', 'method'],
            additionalProperties: false,
          },
        },
      },
    },
    {
      if: { properties: { type: { const: 'pause-session' } } },
      then: {
        properties: {
          data: {
            type: 'object',
            properties: {
              reason: { type: 'string', maxLength: 200 },
            },
            additionalProperties: false,
          },
        },
      },
    },
    {
      if: { properties: { type: { const: 'resume-session' } } },
      then: {
        properties: {
          data: {
            type: 'object',
            additionalProperties: false,
          },
        },
      },
    },
    {
      if: { properties: { type: { const: 'set-feedback' } } },
      then: {
        properties: {
          data: {
            type: 'object',
            properties: {
              brevity: { enum: ['standard', 'concise', 'detailed'] },
              note: { type: 'string', maxLength: 240 },
            },
            required: ['brevity'],
            additionalProperties: false,
          },
        },
      },
    },
    {
      if: { properties: { type: { const: 'companion-order' } } },
      then: {
        properties: {
          data: {
            type: 'object',
            properties: {
              actorId: IDENT,
              orderText: { type: 'string', minLength: 1, maxLength: 600 },
            },
            required: ['actorId', 'orderText'],
            additionalProperties: false,
          },
        },
      },
    },
    {
      if: { properties: { type: { const: 'append-correction' } } },
      then: {
        properties: {
          data: {
            type: 'object',
            properties: {
              targetEventSeq: { type: 'integer', minimum: 1 },
              reason: { type: 'string', minLength: 1, maxLength: 400 },
              replacementNote: { type: 'string', minLength: 1, maxLength: 600 },
              receiptId: IDENT,
              correctedFaces: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'integer', minimum: 1, maximum: 100 } },
            },
            required: ['reason', 'replacementNote'],
            additionalProperties: false,
          },
        },
      },
    },
    {
      if: { properties: { type: { const: 'apply-bridge-reply' } } },
      then: {
        properties: {
          data: {
            type: 'object',
            properties: {
              narration: { type: 'string', minLength: 1, maxLength: 4000 },
              companionSpeech: {
                type: 'object',
                properties: {
                  actorId: IDENT,
                  text: { type: 'string', minLength: 1, maxLength: 1000 },
                },
                required: ['actorId', 'text'],
                additionalProperties: false,
              },
              nextPrompt: { type: 'string', minLength: 1, maxLength: 400 },
              elapsedSecondsDelta: { type: 'integer', minimum: 0, maximum: 86400 },
              pendingRoll: {
                type: 'object',
                properties: {
                  id: IDENT,
                  actionLabel: { type: 'string', minLength: 1, maxLength: 120 },
                  dice: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'integer', minimum: 2, maximum: 100 } },
                  terms: { type: 'array', items: MODIFIER_TERM_SCHEMA },
                  target: { type: 'integer', minimum: -50, maximum: 200 },
                  targetLabel: { type: 'string', minLength: 1, maxLength: 120 },
                  stakes: { type: 'string', minLength: 1, maxLength: 300 },
                },
                required: ['id', 'actionLabel', 'dice', 'terms', 'target', 'targetLabel', 'stakes'],
                additionalProperties: false,
              },
              receipts: { type: 'array', items: RECEIPT_SCHEMA, maxItems: 20 },
              sourceLabel: { type: 'string', minLength: 1, maxLength: 120 },
            },
            required: ['narration', 'nextPrompt'],
            additionalProperties: false,
          },
        },
      },
    },
  ],
} as const;

const validateCreateCampaignFn: ValidateFunction = ajv.compile(CREATE_CAMPAIGN_SCHEMA);
const validateCommandFn: ValidateFunction = ajv.compile(COMMAND_ENVELOPE_SCHEMA);
const validatePreviewFn: ValidateFunction = ajv.compile(PREVIEW_SCHEMA);

function formatErrors(fn: ValidateFunction): string {
  const list = fn.errors ?? [];
  return list.map((e) => `${e.instancePath || '/'} ${e.message ?? 'invalid'}`).join('; ') || 'Validation failed';
}

export function isValidIdentifier(value: unknown): value is string {
  return typeof value === 'string' && IDENTIFIER_PATTERN.test(value);
}

export function validateCreateCampaign(input: unknown): Result<CreateCampaignRequest> {
  if (!validateCreateCampaignFn(input)) {
    return err({ code: 'INVALID_INPUT', message: formatErrors(validateCreateCampaignFn) });
  }
  return ok(input as CreateCampaignRequest);
}

export function validateCommandEnvelope(input: unknown): Result<CommandEnvelope> {
  if (!validateCommandFn(input)) {
    return err({ code: 'INVALID_INPUT', message: formatErrors(validateCommandFn) });
  }
  return ok(input as CommandEnvelope);
}

export function validatePreviewRequest(input: unknown): Result<PreviewRequest> {
  if (!validatePreviewFn(input)) {
    return err({ code: 'INVALID_INPUT', message: formatErrors(validatePreviewFn) });
  }
  return ok(input as PreviewRequest);
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',')}}`;
}
