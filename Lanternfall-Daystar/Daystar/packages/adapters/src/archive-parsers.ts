import { createHash } from 'node:crypto';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { type Result, err, ok } from '@lanternfall/contracts';
import { type StagedArchiveProposal, stageUntrustedArchiveText } from './media-archive.js';

export interface PorExtractedCharacter {
  readonly sha256: string;
  readonly memberName: string;
  readonly name: string;
  readonly classSummary: string;
  readonly level: number;
  readonly hp: number;
  readonly ac: number;
  readonly abilities: Readonly<Record<string, number>>;
  readonly unsupportedTags: readonly string[];
  readonly externalEntitiesBlocked: true;
}

/**
 * Pure-Node read-only ZIP member reader for Hero Lab Classic .por containers.
 * Never writes to disk, never executes external XML entities (DOCTYPE/ENTITY blocked),
 * and stages unfamiliar structures conservatively as unsupported.
 */
export function extractPorStatblockXml(porBytes: Buffer): Result<PorExtractedCharacter> {
  const sha256 = createHash('sha256').update(porBytes).digest('hex');

  // Parse ZIP End of Central Directory (signature 0x06054b50)
  let eocdOffset = -1;
  for (let i = porBytes.length - 22; i >= Math.max(0, porBytes.length - 65558); i -= 1) {
    if (porBytes.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    return err({ code: 'INVALID_INPUT', message: 'Not a valid ZIP/.por container (missing EOCD signature).' });
  }

  const totalEntries = porBytes.readUInt16LE(eocdOffset + 10);
  let cdOffset = porBytes.readUInt32LE(eocdOffset + 16);

  let xmlMemberName: string | null = null;
  let xmlContent: string | null = null;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cdOffset + 46 > porBytes.length || porBytes.readUInt32LE(cdOffset) !== 0x02014b50) {
      break;
    }
    const compression = porBytes.readUInt16LE(cdOffset + 10);
    const compressedSize = porBytes.readUInt32LE(cdOffset + 20);
    const nameLen = porBytes.readUInt16LE(cdOffset + 28);
    const extraLen = porBytes.readUInt16LE(cdOffset + 30);
    const commentLen = porBytes.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = porBytes.readUInt32LE(cdOffset + 42);
    const memberName = porBytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString('utf-8');

    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (memberName.includes('statblocks_xml') && memberName.endsWith('.xml')) {
      const lNameLen = porBytes.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = porBytes.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const slice = porBytes.subarray(dataStart, dataStart + compressedSize);
      const raw = compression === 0 ? slice : compression === 8 ? inflateRawSync(slice) : null;
      if (!raw) {
        return err({ code: 'INVALID_INPUT', message: `Unsupported ZIP compression method ${compression}.` });
      }
      xmlMemberName = memberName;
      xmlContent = raw.toString('utf-8');
      break;
    }
  }

  if (!xmlMemberName || !xmlContent) {
    return err({
      code: 'INVALID_INPUT',
      message: 'No confirmed statblocks_xml/*.xml member found in .por archive; staged as unsupported format.',
    });
  }

  // Strictly reject XML DOCTYPE / ENTITY (XXE defense)
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xmlContent)) {
    return err({
      code: 'FORBIDDEN',
      message: 'XML external entity or DOCTYPE declarations are forbidden in imported .por statblocks.',
    });
  }

  const charTag = xmlContent.match(/<character\b([^>]*)>/i)?.[1] ?? '';
  const attr = (tagAttrs: string, key: string): string | undefined =>
    tagAttrs.match(new RegExp(`${key}="([^"]*)"`, 'i'))?.[1];

  const name = attr(charTag, 'name') ?? 'Unnamed Character';
  const classesTag = xmlContent.match(/<classes\b([^>]*)>/i)?.[1] ?? '';
  const classSummary = attr(classesTag, 'summary') ?? 'Adventurer 1';
  const level = Number(attr(classesTag, 'level') ?? '1') || 1;
  const healthTag = xmlContent.match(/<health\b([^>]*)>/i)?.[1] ?? '';
  const hp = Number(attr(healthTag, 'hitpoints') ?? '10') || 10;
  const acTag = xmlContent.match(/<armorclass\b([^>]*)>/i)?.[1] ?? '';
  const ac = Number(attr(acTag, 'ac') ?? '10') || 10;

  const abilities: Record<string, number> = {};
  const attrRegex = /<attribute\b[^>]*name="([^"]+)"[^>]*>[\s\S]*?<attrvalue\b[^>]*modified="(\d+)"/gi;
  for (const m of xmlContent.matchAll(attrRegex)) {
    if (m[1] && m[2]) {
      abilities[m[1]] = Number(m[2]);
    }
  }

  const unsupportedTags: string[] = [];
  if (/<mythic\b/i.test(xmlContent)) unsupportedTags.push('mythic');
  if (/<minions\b/i.test(xmlContent)) unsupportedTags.push('minions-staged');

  return ok({
    sha256,
    memberName: xmlMemberName,
    name,
    classSummary,
    level,
    hp,
    ac,
    abilities,
    unsupportedTags,
    externalEntitiesBlocked: true,
  });
}

/**
 * Pure-Node minimal PDF text-stream extractor (Phase 13 · F03 Import).
 * Extracts plain & FlateDecode PDF content streams into page-anchored records,
 * ignores embedded JavaScript/OpenAction/Launch actions, and routes all text through
 * stageUntrustedArchiveText so malicious instructions are isolated as passive data.
 */
export function ingestLocalPdfBytes(options: {
  readonly sourceId: string;
  readonly edition: string;
  readonly pdfBytes: Buffer;
}): Result<StagedArchiveProposal & { readonly skippedEmbeddedActions: number }> {
  const header = options.pdfBytes.subarray(0, 8).toString('latin1');
  if (!header.startsWith('%PDF-')) {
    return err({ code: 'INVALID_INPUT', message: 'File does not start with %PDF- signature.' });
  }

  const rawLatin = options.pdfBytes.toString('latin1');
  const skippedEmbeddedActions = (rawLatin.match(/\/(JavaScript|JS|OpenAction|Launch|URI)\b/g) ?? []).length;

  // Extract text operators `(text) Tj` from all streams (both raw and FlateDecode)
  const pages: Array<{ printedPage: number; heading: string; gmOnly: boolean; text: string }> = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let pageNum = 0;

  for (const match of rawLatin.matchAll(streamRegex)) {
    const streamBody = match[1] ?? '';
    let decoded = streamBody;
    try {
      const buf = Buffer.from(streamBody, 'latin1');
      decoded = inflateSync(buf).toString('utf-8');
    } catch {
      // uncompressed text stream
    }

    const literalMatches = [...decoded.matchAll(/\(([^()]*)\)\s*Tj/g)].map((m) =>
      (m[1] ?? '').replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/\\\\/g, '\\'),
    );
    if (literalMatches.length === 0) continue;

    pageNum += 1;
    const text = literalMatches.join(' ').trim();
    const gmOnly = /\b(GM ONLY|SECRET|KEYED ROOM|TRAP DC)\b/i.test(text);
    const headingMatch = text.match(/^([^.:\n]{3,60})/);
    pages.push({
      printedPage: pageNum,
      heading: headingMatch?.[1]?.trim() || `Page ${pageNum}`,
      gmOnly,
      text,
    });
  }

  if (pages.length === 0) {
    return err({
      code: 'INVALID_INPUT',
      message: 'No extractable text streams found in PDF (scanned image-only PDFs require local OCR).',
    });
  }

  const staged = stageUntrustedArchiveText({
    sourceId: options.sourceId,
    edition: options.edition,
    pages,
  });

  return ok({
    ...staged,
    skippedEmbeddedActions,
  });
}
