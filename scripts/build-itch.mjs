import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(REPO, 'dist-itch');
const ZIP_PATH = path.join(REPO, 'tobi-itch.zip');

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.rmSync(ZIP_PATH, { force: true });

// 1. Build with relative base path for itch.io iframe subpath hosting (/html/<id>/)
execFileSync('npx', ['vite', 'build', '--base=./', '--outDir', 'dist-itch'], {
  cwd: REPO,
  stdio: 'inherit',
});

// 2. Strip Vercel-only analytics script from itch.io index.html
const indexPath = path.join(OUT_DIR, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
html = html.replace(/\s*<script defer src="\/_vercel\/insights\/script\.js"><\/script>\s*/g, '\n');
fs.writeFileSync(indexPath, html);

// 3. Rewrite any root-absolute /art/ CSS url() references to ../art/ inside assets/*.css
const assetsDir = path.join(OUT_DIR, 'assets');
if (fs.existsSync(assetsDir)) {
  for (const file of fs.readdirSync(assetsDir)) {
    if (!file.endsWith('.css')) continue;
    const cssPath = path.join(assetsDir, file);
    const css = fs.readFileSync(cssPath, 'utf8');
    const updated = css.replace(/url\((['"]?)\/art\//g, 'url($1../art/');
    if (updated !== css) fs.writeFileSync(cssPath, updated);
  }
}

// 4. Zip dist-itch contents cleanly at archive root
execFileSync('zip', ['-r', '-q', ZIP_PATH, '.'], { cwd: OUT_DIR, stdio: 'inherit' });
fs.rmSync(OUT_DIR, { recursive: true, force: true });

const sizeMb = (fs.statSync(ZIP_PATH).size / (1024 * 1024)).toFixed(2);
console.log(`Built ${ZIP_PATH} (${sizeMb} MB)`);
