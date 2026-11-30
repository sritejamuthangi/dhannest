/**
 * Verifies every locale file has exactly the same keys as en.json and that ICU placeholders
 * ({name}, {count, plural, ...}) match. Exits with code 1 on any problem.
 *
 * Usage: pnpm i18n:check
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

const MESSAGES_DIR = path.join(process.cwd(), 'src', 'i18n', 'messages');
const SOURCE_LOCALE = 'en';

export function flatten(value: Json, prefix = '', out: Map<string, string> = new Map()) {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out);
    }
  } else {
    out.set(prefix, typeof value === 'string' ? value : JSON.stringify(value));
  }
  return out;
}

/** Extracts top-level ICU argument names, e.g. "{count, plural, one {# item}}" → ["count"]. */
export function placeholders(message: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  for (let i = 0; i < message.length; i++) {
    const char = message[i];
    if (char === "'") {
      // ICU escaping: skip quoted literal sections.
      const end = message.indexOf("'", i + 1);
      if (end > i) i = end;
      continue;
    }
    if (char === '{') {
      if (depth === 0) {
        const match = /^\{\s*([A-Za-z0-9_]+)/.exec(message.slice(i));
        if (match?.[1]) names.add(match[1]);
      }
      depth++;
    } else if (char === '}') {
      depth = Math.max(0, depth - 1);
    }
  }
  return [...names].sort();
}

function main() {
  if (!existsSync(MESSAGES_DIR)) {
    console.log('i18n: no messages directory yet — nothing to check.');
    return;
  }
  const files = readdirSync(MESSAGES_DIR).filter((file) => file.endsWith('.json'));
  const sourceFile = `${SOURCE_LOCALE}.json`;
  if (!files.includes(sourceFile)) {
    console.error(`i18n: missing source locale file ${sourceFile}`);
    process.exit(1);
  }
  const load = (file: string) =>
    flatten(JSON.parse(readFileSync(path.join(MESSAGES_DIR, file), 'utf8')) as Json);
  const source = load(sourceFile);
  let problems = 0;

  for (const file of files) {
    if (file === sourceFile) continue;
    const target = load(file);
    const locale = file.replace(/\.json$/, '');
    for (const [key, message] of source) {
      const translated = target.get(key);
      if (translated === undefined) {
        console.error(`✗ [${locale}] missing key: ${key}`);
        problems++;
        continue;
      }
      const expected = placeholders(message).join(',');
      const actual = placeholders(translated).join(',');
      if (expected !== actual) {
        console.error(
          `✗ [${locale}] placeholder mismatch in ${key}: expected {${expected}} got {${actual}}`,
        );
        problems++;
      }
    }
    for (const key of target.keys()) {
      if (!source.has(key)) {
        console.error(`✗ [${locale}] extra key not in ${sourceFile}: ${key}`);
        problems++;
      }
    }
  }

  if (problems > 0) {
    console.error(`\ni18n check failed with ${problems} problem(s).`);
    process.exit(1);
  }
  console.log(
    `✓ i18n: ${files.length} locale file(s), ${source.size} keys each, placeholders match.`,
  );
}

const invokedDirectly = process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/check-i18n.ts');
if (invokedDirectly) main();
