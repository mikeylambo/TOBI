// Builds the YouTube Playables bundle (tobi-yt-playable.zip) from the yt-playable branch.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(REPO, 'dist-playables');
const ZIP_PATH = path.join(REPO, 'tobi-yt-playable.zip');
const ALLOWED_EXTERNAL = ['https://www.youtube.com/game_api/v1'];

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.rmSync(ZIP_PATH, { force: true });

execFileSync('npx', ['vite', 'build', '--base=./', '--outDir', 'dist-playables'], { cwd: REPO, stdio: 'inherit' });

// Guard: Playables bundles must be self-contained. Fail on any script/link/url() pointing off-bundle
// other than the official SDK. (Plain-text URLs inside JS strings are not loads and are ignored.)
const problems = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.(html|css)$/.test(f.name)) {
      const text = fs.readFileSync(p, 'utf8');
      const re = /(?:src|href)=["'](https?:\/\/[^"']+)["']|url\(\s*["']?(https?:\/\/[^)"']+)/g;
      for (const m of text.matchAll(re)) {
        const url = m[1] ?? m[2];
        if (!ALLOWED_EXTERNAL.includes(url)) problems.push(`${path.relative(OUT_DIR, p)}: ${url}`);
      }
      if (text.includes('/_vercel/')) problems.push(`${path.relative(OUT_DIR, p)}: Vercel analytics`);
    }
  }
};
walk(OUT_DIR);
if (problems.length > 0) {
  console.error('Playables bundle loads external resources:\n  ' + problems.join('\n  '));
  process.exit(1);
}

execFileSync('zip', ['-r', '-q', ZIP_PATH, '.'], { cwd: OUT_DIR, stdio: 'inherit' });
fs.rmSync(OUT_DIR, { recursive: true, force: true });
const sizeMb = (fs.statSync(ZIP_PATH).size / (1024 * 1024)).toFixed(2);
console.log(`Built ${ZIP_PATH} (${sizeMb} MB)`);
