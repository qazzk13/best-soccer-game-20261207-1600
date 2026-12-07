// main.ts — the hand-in program. Copies game/ and screenshots/ from this
// repository into the output directory and writes dossier.json with the
// kit's buildDossier, exactly as the gate will rebuild it. Deterministic:
// two runs write the same bytes. Node 22 standard library only.

import { cpSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

for (const part of ['game', 'screenshots']) {
  const from = join(repoRoot, part);
  if (!existsSync(from)) {
    throw new Error(`missing ${part}/ in the repository — nothing to hand in`);
  }
  mkdirSync(join(outDir, part), { recursive: true });
  cpSync(from, join(outDir, part), { recursive: true });
}

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`handed in: game/ + screenshots/ + dossier.json (${dossier.length} bytes) -> ${outDir}`);
