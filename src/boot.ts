// Entry point: hold the first paint until the bundled webfonts are ready, so no fallback
// system font ever flashes and stone glyph textures (cached canvas draws) use Outfit.
const FONT_FACES = ['800 16px "Outfit"', '500 16px "Outfit"', '700 16px "Shippori Mincho"', '800 16px "Shippori Mincho"'];
const FONT_TIMEOUT_MS = 3000;

async function waitForFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const load = Promise.all(FONT_FACES.map((f) => document.fonts.load(f))).then(() => undefined);
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS));
  await Promise.race([load.catch(() => undefined), timeout]);
}

void waitForFonts().then(async () => {
  await import('./main');
  document.documentElement.classList.remove('fonts-pending');
});
