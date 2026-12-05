import * as THREE from 'three';

export type GlyphAccent = 'neutral' | 'left' | 'right' | 'shortcut' | 'active';

const textureCache = new Map<string, THREE.CanvasTexture>();

export function getGlyphTexture(label: string, accent: GlyphAccent): THREE.CanvasTexture {
  const key = `${label}|${accent}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // Subtle stone-top medallion ring for readability & Stride/Shortcut tells
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.39;

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    if (accent === 'active') {
      ctx.fillStyle = 'rgba(255, 250, 235, 0.96)';
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 14;
    } else if (accent === 'shortcut') {
      ctx.fillStyle = 'rgba(255, 247, 224, 0.94)';
      ctx.strokeStyle = '#f2994a';
      ctx.lineWidth = 12;
    } else if (accent === 'left') {
      ctx.fillStyle = 'rgba(240, 249, 250, 0.92)';
      ctx.strokeStyle = '#1e7f8c';
      ctx.lineWidth = 12;
    } else if (accent === 'right') {
      ctx.fillStyle = 'rgba(253, 244, 238, 0.92)';
      ctx.strokeStyle = '#d96b43';
      ctx.lineWidth = 12;
    } else {
      ctx.fillStyle = 'rgba(248, 244, 236, 0.88)';
      ctx.strokeStyle = 'rgba(26, 29, 33, 0.25)';
      ctx.lineWidth = 8;
    }
    ctx.fill();
    ctx.stroke();

    // Deep ink-charcoal glyph (#1A1D21) for maximum speed-reading contrast
    ctx.fillStyle = '#1A1D21';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = label.length > 1 ? 86 : 118;
    ctx.font = `800 ${fontSize}px "Inter", "Space Grotesk", system-ui, -apple-system, sans-serif`;
    ctx.fillText(label, cx, cy + 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

export function disposeGlyphTextures(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}
