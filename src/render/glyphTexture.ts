import * as THREE from 'three';

export type GlyphAccent = 'neutral' | 'left' | 'right' | 'shortcut' | 'active' | 'echo' | 'mist';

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
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.41;

    // Soft recessed stone shadow ring
    ctx.beginPath();
    ctx.arc(cx, cy + 4, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 26, 32, 0.14)';
    ctx.fill();

    // Crisp medallion fill & accent ring
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    if (accent === 'echo') {
      ctx.fillStyle = '#f5f0ff';
      ctx.strokeStyle = '#7c3aed';
      ctx.lineWidth = 14;
    } else if (accent === 'mist') {
      ctx.fillStyle = '#e5edf2';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 12;
    } else if (accent === 'active') {
      ctx.fillStyle = '#fffdf7';
      ctx.strokeStyle = '#e88b28';
      ctx.lineWidth = 15;
    } else if (accent === 'shortcut') {
      ctx.fillStyle = '#fff7e6';
      ctx.strokeStyle = '#f2994a';
      ctx.lineWidth = 13;
    } else if (accent === 'left') {
      ctx.fillStyle = '#f0fbfc';
      ctx.strokeStyle = '#157a8c';
      ctx.lineWidth = 13;
    } else if (accent === 'right') {
      ctx.fillStyle = '#fff5f0';
      ctx.strokeStyle = '#d9633c';
      ctx.lineWidth = 13;
    } else {
      ctx.fillStyle = 'rgba(250, 247, 240, 0.94)';
      ctx.strokeStyle = 'rgba(26, 32, 40, 0.22)';
      ctx.lineWidth = 8;
    }
    ctx.fill();
    ctx.stroke();

    // Second inner ring for Echo (×2) stones or subtle hairline otherwise
    ctx.beginPath();
    ctx.arc(cx, cy, r - 16, 0, Math.PI * 2);
    ctx.strokeStyle = accent === 'echo' ? 'rgba(124, 58, 237, 0.55)' : 'rgba(26, 32, 40, 0.08)';
    ctx.lineWidth = accent === 'echo' ? 5 : 2;
    ctx.stroke();

    // Bold, razor-sharp ink glyph
    ctx.fillStyle = accent === 'mist' ? '#475569' : '#151920';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = label.length > 1 ? 80 : 112;
    ctx.font = `800 ${fontSize}px "Outfit", -apple-system, system-ui, sans-serif`;
    ctx.fillText(label, cx, accent === 'echo' ? cy - 8 : cy + 3);

    if (accent === 'echo') {
      ctx.fillStyle = '#7c3aed';
      ctx.font = `800 34px "Outfit", -apple-system, system-ui, sans-serif`;
      ctx.fillText('×2', cx, cy + 56);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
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
