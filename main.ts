// Neon Strikers vs Pixel Rovers — entry program (Node 22, standard library
// only). The game is this directory's game/ folder: plain static files a
// desktop browser loads offline (game/index.html and its ES modules, no
// library and no network request). This program hands it in: it copies
// game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored
// make.fun library.
//
// The program never deletes /output itself: the grader runs it with
// /output as its target, and removing that directory fails the run
// (a lesson from an earlier entry). It only ever removes stale entries
// *inside* the output directory, so a re-run never ships a screenshot
// or a source file the repository no longer holds.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}
// Drop anything the copy left behind from an earlier run — a deleted
// screenshot, a renamed source file — so the output is exactly what the
// repository holds now. See the header: entries inside /output only.
pruneStale(join(here, 'game'), join(out, 'game'));
if (existsSync(join(here, 'screenshots'))) {
  pruneStale(join(here, 'screenshots'), join(out, 'screenshots'));
}

/**
 * Remove entries in `target` that `source` no longer holds. Only entries
 * inside the target directory are removed; the target directory itself is
 * never deleted.
 */
function pruneStale(source: string, target: string): void {
  if (!existsSync(target)) return;
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    const sourceEntry = join(source, entry.name);
    const targetEntry = join(target, entry.name);
    if (!existsSync(sourceEntry)) {
      rmSync(targetEntry, { recursive: true, force: true });
    } else if (entry.isDirectory()) {
      pruneStale(sourceEntry, targetEntry);
    }
  }
}

// The scorer's own caps: only text_max_bytes shapes the bytes; the others
// refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; more than 993 files in game/ or 48 MiB of game files in
// all, or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

/**
 * Every refusal buildDossier would make of the copied entry, one line each.
 * buildDossier stops at the first refusal it meets; this walks the same
 * ground and lists them all, so a local run shows everything to fix.
 */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');

  const gameDir = join(dir, 'game');
  const countTree = (path: string): { entries: number; bytes: number; files: string[] } => {
    let entries = 0;
    let bytes = 0;
    const files: string[] = [];
    const walk = (p: string, rel: string) => {
      for (const e of readdirSync(p, { withFileTypes: true })) {
        entries++;
        const childRel = rel === '' ? e.name : `${rel}/${e.name}`;
        if (Buffer.byteLength(childRel) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
          found.push(`dossier cap: game/${childRel} is a path of ${n(Buffer.byteLength(childRel))} bytes`);
        }
        const st = lstatSync(join(p, e.name));
        if (e.isDirectory()) walk(join(p, e.name), childRel);
        else if (e.isFile()) {
          bytes += st.size;
          files.push(childRel);
        } else {
          found.push(`dossier: game/${childRel} is a symbolic link or special file`);
        }
      }
    };
    try {
      walk(gameDir, '');
    } catch {
      found.push('dossier: game/ is missing or not a directory');
    }
    return { entries, bytes, files };
  };

  const tree = countTree(gameDir);
  if (tree.entries > (caps.game_max_files ?? 993)) {
    found.push(`dossier cap: game/ has ${n(tree.entries)} files and directories (max ${n(caps.game_max_files ?? 993)})`);
  }
  if (tree.bytes > (caps.game_max_bytes ?? 50331648)) {
    found.push(`dossier cap: game/'s files come to ${n(tree.bytes)} bytes (max ${n(caps.game_max_bytes ?? 50331648)})`);
  }
  const index = tree.files.find((f) => f === 'index.html');
  if (index === undefined) found.push('dossier: game/index.html is missing');
  else if (lstatSync(join(gameDir, 'index.html')).size > INDEX_HTML_MAX_BYTES) {
    found.push(`dossier cap: game/index.html is over ${n(INDEX_HTML_MAX_BYTES)} bytes`);
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  let shots: string[] = [];
  try {
    shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
  } catch {
    found.push('dossier: screenshots/ is missing or not a directory');
  }
  if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
  if (shots.length > maxShots) {
    found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)})`);
  }
  for (const name of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    if (lstatSync(join(shotsDir, name)).size > maxShotBytes) {
      found.push(`dossier cap: screenshots/${name} is over ${n(maxShotBytes)} bytes`);
    }
  }

  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
