import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Replaces two lint rules (N1, N2) without adding ESLint.
const CORE = path.join(__dirname, '..', '..', 'src', 'core');
const files = readdirSync(CORE).filter((f) => f.endsWith('.ts')).map((f) => [f, readFileSync(path.join(CORE, f), 'utf8')] as const);

describe('core layer', () => {
  it.each(files)('%s imports nothing from Electron', (_f, src) => expect(src).not.toMatch(/from ['"]electron['"]|require\(['"]electron['"]\)/));
  it.each(files)('%s uses no `any`', (_f, src) => expect(src).not.toMatch(/:\s*any\b|as any\b|<any>/));
});
