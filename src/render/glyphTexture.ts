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
    if (accent === 'active') {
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

    // Inner subtle hairline ring for tactile engraved look
    ctx.beginPath();
    ctx.arc(cx, cy, r - 14, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(26, 32, 40, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Bold, razor-sharp ink glyph
    ctx.fillStyle = '#151920';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = label.length > 1 ? 82 : 114;
    ctx.font = `800 ${fontSize}px "JetBrains Mono", "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(label, cx, cy + 3);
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
