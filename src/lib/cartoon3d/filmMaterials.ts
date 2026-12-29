import * as THREE from "three";

/**
 * Injects a physically-inspired subsurface scattering (SSS) & backlit rim
 * translucency term into a standard Three.js MeshPhysicalMaterial while
 * preserving full PBR lighting, shadows, bump, roughness, clearcoat, and IBL.
 *
 * This eliminates the hard "opaque plastic toy" look on organic fruit skin
 * (mango, orange, apple, banana, watermelon juice, botanical leaves).
 */
export function applySubsurfaceFruitShader(
  material: THREE.MeshPhysicalMaterial,
  sssColorHex: string | number,
  sssStrength = 0.36
): void {
  const sssColor = new THREE.Color(sssColorHex);

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSssColor = { value: sssColor };
    shader.uniforms.uSssStrength = { value: sssStrength };

    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>
      uniform vec3 uSssColor;
      uniform float uSssStrength;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
      // Soft velvety Fresnel backlit subsurface rim scatter (organic fruit skin glow)
      float sssNdotV = clamp(dot(normal, geometryViewDir), 0.0, 1.0);
      float sssRim = pow(1.0 - sssNdotV, 2.35);
      // Warm upward wrap scatter mimicking sunlight penetrating thin fruit peel
      float sssUp = clamp(normal.y * 0.45 + 0.55, 0.0, 1.0);
      float sssEnergy = (sssRim * 0.82 + 0.18) * sssUp * uSssStrength;
      reflectedLight.indirectDiffuse += uSssColor * diffuseColor.rgb * sssEnergy * 0.62;
      // Clean warm grazing edge separation without milky wash
      reflectedLight.directSpecular += uSssColor * sssRim * (uSssStrength * 0.06);`
    );
  };

  material.customProgramCacheKey = () => `fruit-sss-${sssColor.getHexString()}-${sssStrength.toFixed(2)}`;
  material.needsUpdate = true;
}

export interface AtmosphericSkyConfig {
  zenithColor: string | number;
  midColor: string | number;
  horizonColor: string | number;
  groundColor: string | number;
  sunColor: string | number;
  sunDir: THREE.Vector3;
  sunGlowStrength?: number;
}

/**
 * Builds a real 3D inverted Rayleigh/Mie-inspired atmospheric sky dome with
 * natural zenith-to-horizon scattering, golden horizon haze, and a soft solar
 * corona aligned with the scene's directional key light.
 */
export function createAtmosphericSkyDome(config: AtmosphericSkyConfig): THREE.Mesh {
  const skyGeo = new THREE.SphereGeometry(78, 32, 20);
  const sunDir = config.sunDir.clone().normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(config.zenithColor) },
      uMid: { value: new THREE.Color(config.midColor) },
      uHorizon: { value: new THREE.Color(config.horizonColor) },
      uGround: { value: new THREE.Color(config.groundColor) },
      uSunColor: { value: new THREE.Color(config.sunColor) },
      uSunDir: { value: sunDir },
      uSunGlow: { value: config.sunGlowStrength ?? 0.55 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uSunGlow;
      varying vec3 vWorldDir;

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;

        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.28, h);
          float t2 = smoothstep(0.18, 0.88, h);
          col = mix(uHorizon, uMid, t1);
          col = mix(col, uZenith, t2);
        } else {
          col = mix(uHorizon, uGround, smoothstep(0.0, -0.35, h));
        }

        // Clean tight solar corona (zero hazy white washout across the sky)
        float sunAmt = max(dot(d, uSunDir), 0.0);
        col += uSunColor * pow(sunAmt, 24.0) * (uSunGlow * 0.22);
        col += uSunColor * pow(sunAmt, 128.0) * (uSunGlow * 0.72);
        // Crisp sunlit disk
        col += uSunColor * smoothstep(0.9968, 0.9992, sunAmt) * (uSunGlow * 2.1);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const dome = new THREE.Mesh(skyGeo, skyMat);
  dome.renderOrder = -10;
  return dome;
}

/**
 * Custom theatrical color-grading ShaderPass delivering warm golden-hour
 * highlights / cool slate-teal shadows split toning, gentle cinema S-curve
 * contrast, delicate organic film grain, and optical soft-edge vignette.
 */
export const FilmGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uTexelSize: { value: new THREE.Vector2(1 / 1080, 1 / 1920) },
    uSharpen: { value: 0.34 },
    uWarmHighlights: { value: new THREE.Color(0xfff6ea) },
    uCoolShadows: { value: new THREE.Color(0xe6effa) },
    uGrainAmount: { value: 0.0 },
    uVignetteStrength: { value: 0.09 },
    uSaturation: { value: 1.12 },
    uContrast: { value: 1.09 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uTexelSize;
    uniform float uSharpen;
    uniform vec3 uWarmHighlights;
    uniform vec3 uCoolShadows;
    uniform float uGrainAmount;
    uniform float uVignetteStrength;
    uniform float uSaturation;
    uniform float uContrast;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Delicate optical unsharp-mask luminance sharpening for crisp eyes, skin pores & fabric weave
      if (uSharpen > 0.001) {
        vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb;
        vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb;
        vec3 e = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb;
        vec3 w = texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb;
        vec3 blur = (n + s + e + w) * 0.25;
        vec3 highPass = col - blur;
        // Clamp micro-contrast to avoid harsh ringing/halos on bright edges
        highPass = clamp(highPass, vec3(-0.08), vec3(0.08));
        col += highPass * uSharpen;
      }

      // Gentle theatrical contrast curve pivoted around mid-gray
      col = max(vec3(0.0), (col - 0.5) * uContrast + 0.5);

      // Clean warm highlights / cool shadows split-toning
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = mix(vec3(1.0), uCoolShadows, (1.0 - smoothstep(0.0, 0.45, lum)) * 0.14);
      vec3 highTint = mix(vec3(1.0), uWarmHighlights, smoothstep(0.45, 1.0, lum) * 0.10);
      col *= shadowTint * highTint;

      // Natural vibrant cinema saturation
      float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l2), col, uSaturation);

      // Subtle soft-edge vignette keeping characters completely clear
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - smoothstep(0.44, 0.92, length(centered) * 1.15) * uVignetteStrength;
      col *= vig;

      // Minimal anti-banding dither (avoids hurting video encoder compression sharpness)
      if (uGrainAmount > 0.0001) {
        float grain = (hash12(vUv * 1080.0 + fract(uTime * 0.37) * 97.0) - 0.5);
        col += grain * uGrainAmount * (1.0 - abs(lum - 0.5));
      }

      gl_FragColor = vec4(max(vec3(0.0), col), texel.a);
    }
  `,
};
