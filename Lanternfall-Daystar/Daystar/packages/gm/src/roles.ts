import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface RoleDefinition {
  readonly name: string;
  readonly description: string;
  readonly body: string;
}

export type TurnSituation =
  | 'explore'
  | 'question-witness'
  | 'companion-order'
  | 'stunt'
  | 'combat'
  | 'item-trade'
  | 'thread-complete'
  | 'feedback-correction'
  | 'scene-transition'
  | 'general';

const ROUTING_TABLE: Readonly<Record<TurnSituation, readonly string[]>> = {
  explore: ['pf-world', 'pf-logistics', 'pf-encounters'],
  'question-witness': ['pf-historian', 'pf-npc'],
  'companion-order': ['pf-companions'],
  stunt: ['pf-rules', 'pf-stunts', 'pf-dice'],
  combat: ['pf-combat', 'pf-rules', 'pf-dice'],
  'item-trade': ['pf-rewards', 'pf-logistics', 'pf-character'],
  'thread-complete': ['pf-plot', 'pf-world', 'pf-rewards', 'pf-historian'],
  'feedback-correction': ['pf-feedback', 'pf-audit', 'pf-historian'],
  'scene-transition': ['pf-maps', 'pf-art', 'pf-audio'],
  general: ['pf-gm'],
};

export function routeTaskToRoles(situation: TurnSituation): readonly string[] {
  return ROUTING_TABLE[situation];
}

const DEV_LINE_PATTERN = /\b(G-build|DRIVER\.md|H-tests|vitest|playwright|npm run|TypeScript|Fastify)\b/i;

/**
 * Loads Markdown role bodies from .agents/agents/pf-*.md, strips frontmatter,
 * and strips any development-instruction lines so dev rules never bleed into fiction.
 */
export function loadRoleDefinitions(workspaceRoot: string): ReadonlyMap<string, RoleDefinition> {
  const dir = join(workspaceRoot, '.agents', 'agents');
  const map = new Map<string, RoleDefinition>();
  if (!existsSync(dir)) return map;

  for (const file of readdirSync(dir)) {
    if (!file.startsWith('pf-') || !file.endsWith('.md')) continue;
    const raw = readFileSync(join(dir, file), 'utf-8');
    const parts = raw.split(/^---\s*$/m);
    let name = file.replace(/\.md$/, '');
    let description = '';
    let body = raw;

    if (parts.length >= 3) {
      const frontmatter = parts[1] ?? '';
      body = parts.slice(2).join('---').trim();
      const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
      const descMatch = frontmatter.match(/^description:\s*(.+)$/m);
      if (nameMatch?.[1]) name = nameMatch[1].trim();
      if (descMatch?.[1]) description = descMatch[1].trim();
    }

    const sanitizedBody = body
      .split(/\r?\n/)
      .filter((line) => !DEV_LINE_PATTERN.test(line))
      .join('\n')
      .trim();

    map.set(name, { name, description, body: sanitizedBody });
  }
  return map;
}
