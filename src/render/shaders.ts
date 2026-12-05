import * as THREE from 'three';

export interface StoneTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * Generates procedural limestone albedo + bump maps with subtle natural grain,
 * mineral speckles, and warm travertine variation for tactile 3D stepping stones.
 */
export function createLimestoneTextures(): StoneTextureSet {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  if (actx && bctx) {
    actx.fillStyle = '#f2ece0';
    actx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    // Deterministic pseudo-random grain & mineral speckles
    let s = 1337;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    // Soft cloudy patches
    for (let i = 0; i < 65; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 32;
      const warm = rand() > 0.5;
      actx.fillStyle = warm ? 'rgba(222, 212, 194, 0.16)' : 'rgba(255, 253, 248, 0.18)';
      actx.beginPath();
      actx.arc(x, y, r, 0, Math.PI * 2);
      actx.fill();

      const shade = Math.floor(110 + rand() * 36);
      bctx.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
      bctx.beginPath();
      bctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      bctx.fill();
    }

    // Fine limestone mineral flecks
    for (let i = 0; i < 600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.7 + rand() * 1.8;
      actx.fillStyle = rand() > 0.4 ? 'rgba(130, 122, 108, 0.16)' : 'rgba(255, 255, 255, 0.22)';
      actx.fillRect(x, y, r, r);

      const b = rand() > 0.5 ? 165 : 95;
      bctx.fillStyle = `rgba(${b},${b},${b},0.35)`;
      bctx.fillRect(x, y, r, r);
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

/**
 * Custom GLSL stylized river water shader:
 * - Animated scrolling dual-layer ripples + caustic shimmer
 * - Shallow-to-deep jade/emerald bank gradient
 * - Grazing-angle sky Fresnel reflection + sparkling sunlit specular glints
 * - Subtle animated bank shoreline foam
 */
export function createWaterShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlowSpeed: { value: 1.0 },
      uDeepColor: { value: new THREE.Color(0x0f4d59) },
      uShallowColor: { value: new THREE.Color(0x278a8c) },
      uSkyColor: { value: new THREE.Color(0xbce7f5) },
      uSunColor: { value: new THREE.Color(0xfff5d6) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlowSpeed;
      varying vec3 vWorldPos;
      varying vec3 vNormal;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float w1 = sin(wp.z * 0.55 - uTime * 2.1 * uFlowSpeed + wp.x * 0.35) * 0.055;
        float w2 = cos(wp.x * 0.75 + wp.z * 0.38 - uTime * 1.6 * uFlowSpeed) * 0.035;
        wp.y += w1 + w2;

        float dx = cos(wp.z * 0.55 - uTime * 2.1 * uFlowSpeed + wp.x * 0.35) * 0.055 * 0.35
                 - sin(wp.x * 0.75 + wp.z * 0.38 - uTime * 1.6 * uFlowSpeed) * 0.035 * 0.75;
        float dz = cos(wp.z * 0.55 - uTime * 2.1 * uFlowSpeed + wp.x * 0.35) * 0.055 * 0.55
                 - sin(wp.x * 0.75 + wp.z * 0.38 - uTime * 1.6 * uFlowSpeed) * 0.035 * 0.38;

        vNormal = normalize(vec3(-dx, 1.0, -dz));
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlowSpeed;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;

      varying vec3 vWorldPos;
      varying vec3 vNormal;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec2 uv1 = vWorldPos.xz * 0.42 + vec2(0.0, -uTime * 0.55 * uFlowSpeed);
        vec2 uv2 = vWorldPos.xz * 0.85 + vec2(uTime * 0.14, -uTime * 0.92 * uFlowSpeed);
        float n1 = noise(uv1);
        float n2 = noise(uv2);
        float caustic = smoothstep(0.56, 0.92, (n1 + n2) * 0.5);

        // Shallow turquoise near riverbanks (|x| near 4.8) → deep jade in center
        float bankFactor = smoothstep(2.0, 4.9, abs(vWorldPos.x));
        vec3 baseWater = mix(uDeepColor, uShallowColor, bankFactor * 0.78 + n1 * 0.22);

        // Subtle sunlit caustic ribbons
        baseWater += uShallowColor * caustic * 0.28;

        // Perturbed normal for crisp sparkles & Fresnel
        vec3 N = normalize(vNormal + vec3((n1 - 0.5) * 0.24, 0.0, (n2 - 0.5) * 0.24));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

        vec3 color = mix(baseWater, uSkyColor, clamp(fresnel * 0.62, 0.0, 0.62));

        // Sunlit specular glints
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 96.0);
        float sparkle = smoothstep(0.45, 0.85, spec) * (0.65 + 0.35 * n2);
        color += uSunColor * sparkle * 1.15;

        // Animated bank shoreline foam
        float foamEdge = smoothstep(4.35, 4.95, abs(vWorldPos.x) + (n2 - 0.5) * 0.45);
        color = mix(color, vec3(0.94, 0.98, 0.99), foamEdge * 0.65);

        // Soft distance atmospheric haze
        float dist = length(cameraPosition - vWorldPos);
        float fog = smoothstep(26.0, 62.0, dist);
        color = mix(color, uSkyColor, fog);

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

/**
 * Custom GLSL atmospheric sky dome with vertical gradient + glowing sun disc.
 */
export function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color(0x4ea3d9) },
      uHorizonColor: { value: new THREE.Color(0xdaf0f7) },
      uSunColor: { value: new THREE.Color(0xfff5d6) },
      uSunDir: { value: new THREE.Vector3(0.32, 0.45, 0.83).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 1.45 + 0.08, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.65));

        // Soft sun glow + crisp bright sun disc
        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 10.0) * 0.35;
        col += uSunColor * smoothstep(0.995, 0.9992, sunAmt) * 0.95;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
