import * as THREE from "three";
import { FruitId } from "../../types/cartoon";

export interface FruitTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface PairedPbrTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return [c, ctx];
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
  wrapClamp = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = !wrapClamp && repeatX >= 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = !wrapClamp && repeatY >= 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(16, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTex(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
  wrapClamp = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = !wrapClamp && repeatX >= 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = !wrapClamp && repeatY >= 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(16, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates rich, film-grade procedural PBR texture sets (albedo + bump + roughness)
 * for each fruit species with organic pores, blush transitions, fibers, waxiness,
 * and embossed scales that hold up cleanly in tight 9:16 close-ups.
 */
export function createFruitTextures(fruitId: FruitId, maxAniso: number): FruitTextureSet {
  const size = 1024;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const rand = seededRand(
    fruitId === "mango"
      ? 1101
      : fruitId === "banana"
        ? 2203
        : fruitId === "watermelon"
          ? 3307
          : fruitId === "orange"
            ? 4409
            : fruitId === "apple"
              ? 5503
              : 6607
  );

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#686868";
  rCtx.fillRect(0, 0, size, size);

  if (fruitId === "mango") {
    // Sun-kissed Alphonso / Kent mango gradient
    const grad = aCtx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, "#6F9B2D");
    grad.addColorStop(0.11, "#E59819");
    grad.addColorStop(0.32, "#FBBF24");
    grad.addColorStop(0.58, "#F59E0B");
    grad.addColorStop(0.84, "#E04F16");
    grad.addColorStop(1.0, "#A32215");
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, size, size);

    // Rich crimson sunlit shoulder blush
    const blush = aCtx.createRadialGradient(size * 0.56, size * 0.28, 12, size * 0.56, size * 0.30, size * 0.42);
    blush.addColorStop(0, "rgba(210, 32, 42, 0.78)");
    blush.addColorStop(0.42, "rgba(234, 88, 12, 0.44)");
    blush.addColorStop(1, "rgba(234, 88, 12, 0)");
    aCtx.fillStyle = blush;
    aCtx.fillRect(0, 0, size, size);

    // Golden warm cheek highlight opposite blush
    const gold = aCtx.createRadialGradient(size * 0.24, size * 0.58, 10, size * 0.24, size * 0.58, size * 0.38);
    gold.addColorStop(0, "rgba(254, 245, 165, 0.58)");
    gold.addColorStop(0.6, "rgba(253, 224, 71, 0.18)");
    gold.addColorStop(1, "rgba(253, 224, 71, 0)");
    aCtx.fillStyle = gold;
    aCtx.fillRect(0, 0, size, size);

    // Delicate vertical organic skin striations
    for (let x = 0; x < size; x += 3) {
      aCtx.fillStyle = rand() > 0.5 ? "rgba(254,249,195,0.045)" : "rgba(154,52,18,0.055)";
      aCtx.fillRect(x, 0, 2 + rand() * 3, size);
    }

    // Fine natural mango lenticels (speckles with tiny recessed rim)
    for (let i = 0; i < 2200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 0.65 + rand() * 1.45;
      aCtx.fillStyle = rand() > 0.24 ? "rgba(255,247,204,0.34)" : "rgba(120,48,14,0.18)";
      aCtx.beginPath();
      aCtx.arc(x, y, rad, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = "rgba(100,100,100,0.5)";
      bCtx.beginPath();
      bCtx.arc(x, y, rad, 0, Math.PI * 2);
      bCtx.fill();

      const rv = Math.floor(62 + rand() * 44);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x - 1, y - 1, 2.5, 2.5);
    }
    rCtx.fillStyle = "rgba(56,56,56,0.42)";
    rCtx.fillRect(0, 0, size, size);
  } else if (fruitId === "banana") {
    const grad = aCtx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, "#4D7C0F");
    grad.addColorStop(0.06, "#A3E635");
    grad.addColorStop(0.14, "#FDE047");
    grad.addColorStop(0.55, "#FACC15");
    grad.addColorStop(0.86, "#EAB308");
    grad.addColorStop(0.95, "#78350F");
    grad.addColorStop(1.0, "#3F1A08");
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, size, size);

    // Subtle 5-faceted peel ridges for realistic banana curvature highlights
    for (let r = 0; r < 5; r++) {
      const rx = ((r + 0.5) / 5) * size;
      const rg = aCtx.createLinearGradient(rx - 28, 0, rx + 28, 0);
      rg.addColorStop(0, "rgba(161,98,7,0)");
      rg.addColorStop(0.5, "rgba(254,249,195,0.22)");
      rg.addColorStop(1, "rgba(161,98,7,0)");
      aCtx.fillStyle = rg;
      aCtx.fillRect(rx - 28, 0, 56, size);

      const bg = bCtx.createLinearGradient(rx - 24, 0, rx + 24, 0);
      bg.addColorStop(0, "rgba(128,128,128,0)");
      bg.addColorStop(0.5, "rgba(182,182,182,0.5)");
      bg.addColorStop(1, "rgba(128,128,128,0)");
      bCtx.fillStyle = bg;
      bCtx.fillRect(rx - 24, 0, 48, size);
    }

    // Fine longitudinal fiber lines
    for (let x = 0; x < size; x += 5) {
      const alpha = 0.035 + rand() * 0.045;
      aCtx.fillStyle = x % 10 === 0 ? `rgba(146,64,14,${alpha})` : `rgba(254,249,195,${alpha})`;
      aCtx.fillRect(x, 0, 2, size);
    }

    // Delicate organic sugar flecks (sparingly placed for cute appetizing look)
    for (let i = 0; i < 320; i++) {
      const x = rand() * size;
      const y = (0.14 + rand() * 0.72) * size;
      const rad = 0.8 + rand() * 2.0;
      aCtx.fillStyle = `rgba(113, 63, 18, ${0.12 + rand() * 0.24})`;
      aCtx.beginPath();
      aCtx.ellipse(x, y, rad * 1.4, rad * 0.8, rand() * Math.PI, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = "rgba(96,96,96,0.4)";
      bCtx.beginPath();
      bCtx.arc(x, y, rad, 0, Math.PI * 2);
      bCtx.fill();
    }
    rCtx.fillStyle = "#828282";
    rCtx.fillRect(0, 0, size, size);
  } else if (fruitId === "watermelon") {
    // Translucent ruby-coral crystalline flesh with luscious radial depth
    const flesh = aCtx.createLinearGradient(0, 0, 0, size);
    flesh.addColorStop(0.0, "#BE123C");
    flesh.addColorStop(0.28, "#E11D48");
    flesh.addColorStop(0.62, "#F43F5E");
    flesh.addColorStop(0.83, "#FDA4AF");
    flesh.addColorStop(0.91, "#FEF9C3");
    flesh.addColorStop(1.0, "#DCFCE7");
    aCtx.fillStyle = flesh;
    aCtx.fillRect(0, 0, size, size);

    // Rich juicy sugar-heart glow
    const core = aCtx.createRadialGradient(size * 0.5, size * 0.34, 16, size * 0.5, size * 0.36, size * 0.48);
    core.addColorStop(0, "rgba(255, 85, 115, 0.35)");
    core.addColorStop(1, "rgba(190, 18, 60, 0)");
    aCtx.fillStyle = core;
    aCtx.fillRect(0, 0, size, size);

    // Glistening crystalline pulp cells
    for (let i = 0; i < 2400; i++) {
      const x = rand() * size;
      const y = rand() * size * 0.87;
      const rad = 0.9 + rand() * 3.1;
      aCtx.fillStyle = rand() > 0.42 ? "rgba(190,18,60,0.16)" : "rgba(255,228,230,0.28)";
      aCtx.beginPath();
      aCtx.arc(x, y, rad, 0, Math.PI * 2);
      aCtx.fill();

      const shade = rand() > 0.5 ? 176 : 92;
      bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
      bCtx.beginPath();
      bCtx.arc(x, y, rad * 0.78, 0, Math.PI * 2);
      bCtx.fill();

      // Low-roughness wet glistening cells
      const rs = Math.floor(32 + rand() * 52);
      rCtx.fillStyle = `rgb(${rs},${rs},${rs})`;
      rCtx.fillRect(x, y, rad * 1.3, rad * 1.3);
    }
  } else if (fruitId === "orange") {
    const grad = aCtx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, "#D9480F");
    grad.addColorStop(0.28, "#FB923C");
    grad.addColorStop(0.58, "#F97316");
    grad.addColorStop(0.88, "#EA580C");
    grad.addColorStop(1.0, "#B43C0A");
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, size, size);

    // Signature dense Valencia citrus peel oil-gland dimples
    for (let i = 0; i < 5200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 1.0 + rand() * 2.0;
      aCtx.fillStyle = rand() > 0.48 ? "rgba(154,52,18,0.22)" : "rgba(255,220,168,0.20)";
      aCtx.beginPath();
      aCtx.arc(x, y, rad, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = "rgba(44,44,44,0.74)";
      bCtx.beginPath();
      bCtx.arc(x, y, rad, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.fillStyle = "rgba(212,212,212,0.52)";
      bCtx.beginPath();
      bCtx.arc(x - 0.8, y - 0.8, rad * 0.48, 0, Math.PI * 2);
      bCtx.fill();

      const rVal = Math.floor(54 + rand() * 58);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(x - 1, y - 1, 2.8, 2.8);
    }
  } else if (fruitId === "apple") {
    // Deep, rich Honeycrisp / Red Delicious crimson apple (ZERO radial onion stripes!)
    const grad = aCtx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, "#4A090E");   // calyx base hollow
    grad.addColorStop(0.10, "#7F1219");
    grad.addColorStop(0.28, "#A9171E");
    grad.addColorStop(0.55, "#BE1E22");  // rich juicy mid crimson
    grad.addColorStop(0.78, "#991318");
    grad.addColorStop(0.92, "#6E0F12");
    grad.addColorStop(1.0, "#4E1D0C");   // stem cavity russet
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, size, size);

    // Subtle organic russet & warm golden-scarlet shoulder mottling (soft radial blotches)
    const blushA = aCtx.createRadialGradient(size * 0.30, size * 0.56, 20, size * 0.30, size * 0.56, size * 0.34);
    blushA.addColorStop(0, "rgba(217, 119, 6, 0.24)");
    blushA.addColorStop(0.55, "rgba(185, 28, 28, 0.14)");
    blushA.addColorStop(1, "rgba(185, 28, 28, 0)");
    aCtx.fillStyle = blushA;
    aCtx.fillRect(0, 0, size, size);

    const blushB = aCtx.createRadialGradient(size * 0.72, size * 0.34, 15, size * 0.72, size * 0.34, size * 0.30);
    blushB.addColorStop(0, "rgba(127, 14, 22, 0.32)");
    blushB.addColorStop(1, "rgba(127, 14, 22, 0)");
    aCtx.fillStyle = blushB;
    aCtx.fillRect(0, 0, size, size);

    // Very soft painterly color clouds (prevents flat solid red without causing pole stripes)
    for (let i = 0; i < 90; i++) {
      const mx = rand() * size;
      const my = size * (0.12 + rand() * 0.76);
      const mr = 42 + rand() * 95;
      const mg = aCtx.createRadialGradient(mx, my, 4, mx, my, mr);
      const warm = rand() > 0.45;
      mg.addColorStop(0, warm ? "rgba(220, 38, 38, 0.10)" : "rgba(88, 10, 14, 0.13)");
      mg.addColorStop(1, "rgba(0,0,0,0)");
      aCtx.fillStyle = mg;
      aCtx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }

    // Subtle organic top stem-cavity greenish-russet blush
    const russet = aCtx.createLinearGradient(0, size * 0.84, 0, size);
    russet.addColorStop(0, "rgba(120, 53, 15, 0)");
    russet.addColorStop(0.65, "rgba(113, 63, 18, 0.38)");
    russet.addColorStop(1, "rgba(87, 52, 16, 0.62)");
    aCtx.fillStyle = russet;
    aCtx.fillRect(0, size * 0.84, size, size * 0.16);

    // Realistic organic apple skin lenticels (fine subtle tan speckles + faint micro-bumps)
    bCtx.fillStyle = "#808080";
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = "#565656"; // satin-wax orchard apple sheen (not wet plastic!)
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 2400; i++) {
      const x = rand() * size;
      const y = size * (0.06 + rand() * 0.88);
      const rad = 0.8 + rand() * 1.1;
      aCtx.fillStyle = rand() > 0.3 ? `rgba(245, 222, 179, ${0.14 + rand() * 0.18})` : `rgba(82, 16, 16, 0.18)`;
      aCtx.beginPath();
      aCtx.arc(x, y, rad, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = rand() > 0.5 ? "rgba(104,104,104,0.38)" : "rgba(150,150,150,0.30)";
      bCtx.beginPath();
      bCtx.arc(x, y, rad * 1.15, 0, Math.PI * 2);
      bCtx.fill();

      const rv = Math.floor(68 + rand() * 44);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
      rCtx.fillRect(x - 2, y - 2, 4, 4);
    }
    // Gentle soft orange-peel wax micro-variation across roughness
    for (let i = 0; i < 160; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 28 + rand() * 64;
      const rv = Math.floor(72 + rand() * 34);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.16)`;
      rCtx.beginPath();
      rCtx.arc(x, y, rad, 0, Math.PI * 2);
      rCtx.fill();
    }
  } else {
    // Pineapple sculpted golden diamond armor bracts
    aCtx.fillStyle = "#78350F";
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = "#262626";
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = "#C4C4C4";
    rCtx.fillRect(0, 0, size, size);

    const cellsX = 11;
    const cellsY = 9;
    const cw = size / cellsX;
    const ch = size / cellsY;

    for (let row = -1; row <= cellsY; row++) {
      for (let col = -1; col <= cellsX; col++) {
        const cx = (col + (row % 2 === 0 ? 0 : 0.5)) * cw;
        const cy = row * ch;

        const g = aCtx.createRadialGradient(cx, cy - ch * 0.12, 2, cx, cy, cw * 0.62);
        g.addColorStop(0.0, "#FEF9C3");
        g.addColorStop(0.32, "#FBBF24");
        g.addColorStop(0.72, "#D97706");
        g.addColorStop(0.92, "#92400E");
        g.addColorStop(1.0, "#451A03");
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.moveTo(cx, cy - ch * 0.56);
        aCtx.lineTo(cx + cw * 0.54, cy);
        aCtx.lineTo(cx, cy + ch * 0.56);
        aCtx.lineTo(cx - cw * 0.54, cy);
        aCtx.closePath();
        aCtx.fill();

        aCtx.strokeStyle = "#3F1A04";
        aCtx.lineWidth = 2.6;
        aCtx.stroke();

        // Raised golden bract highlight tip
        aCtx.fillStyle = "#78350F";
        aCtx.beginPath();
        aCtx.ellipse(cx, cy + ch * 0.05, cw * 0.14, ch * 0.09, 0, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.fillStyle = "rgba(254, 240, 138, 0.55)";
        aCtx.beginPath();
        aCtx.ellipse(cx, cy - ch * 0.06, cw * 0.18, ch * 0.08, 0, 0, Math.PI * 2);
        aCtx.fill();

        // Deeply embossed diamond bump map
        const bg = bCtx.createRadialGradient(cx, cy - ch * 0.06, 2, cx, cy, cw * 0.56);
        bg.addColorStop(0, "#FFFFFF");
        bg.addColorStop(0.62, "#B4B4B4");
        bg.addColorStop(1, "#181818");
        bCtx.fillStyle = bg;
        bCtx.beginPath();
        bCtx.moveTo(cx, cy - ch * 0.52);
        bCtx.lineTo(cx + cw * 0.5, cy);
        bCtx.lineTo(cx, cy + ch * 0.52);
        bCtx.lineTo(cx - cw * 0.5, cy);
        bCtx.closePath();
        bCtx.fill();

        rCtx.fillStyle = "#7A7A7A";
        rCtx.beginPath();
        rCtx.arc(cx, cy - ch * 0.04, cw * 0.3, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  }

  return {
    map: finalizeColorTex(albedoC, maxAniso, 1, 1, true),
    bumpMap: finalizeDataTex(bumpC, maxAniso, 1, 1, true),
    roughnessMap: finalizeDataTex(roughC, maxAniso, 1, 1, true),
  };
}

export function createWatermelonRindTextures(maxAniso: number): FruitTextureSet {
  const size = 1024;
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const rand = seededRand(9901);

  aCtx.fillStyle = "#166534";
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#525252";
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 12; i++) {
    const baseX = (i / 12) * size;
    aCtx.strokeStyle = i % 2 === 0 ? "#052E16" : "#4ADE80";
    aCtx.lineWidth = 18 + rand() * 14;
    aCtx.globalAlpha = i % 2 === 0 ? 0.72 : 0.36;
    aCtx.beginPath();
    for (let y = 0; y <= size; y += 20) {
      const ox = Math.sin(y * 0.045 + i) * 16 + (rand() - 0.5) * 7;
      if (y === 0) aCtx.moveTo(baseX + ox, y);
      else aCtx.lineTo(baseX + ox, y);
    }
    aCtx.stroke();
  }
  aCtx.globalAlpha = 1;

  for (let i = 0; i < 1000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    aCtx.fillStyle = rand() > 0.5 ? "rgba(187,247,208,0.16)" : "rgba(5,46,22,0.18)";
    aCtx.fillRect(x, y, 3, 3);
    bCtx.fillStyle = rand() > 0.5 ? "rgba(155,155,155,0.28)" : "rgba(95,95,95,0.28)";
    bCtx.fillRect(x, y, 3, 3);
  }

  return {
    map: finalizeColorTex(albedoC, maxAniso, 2, 1),
    bumpMap: finalizeDataTex(bumpC, maxAniso, 2, 1),
    roughnessMap: finalizeDataTex(roughC, maxAniso, 2, 1),
  };
}

/**
 * Generates ultra-appealing glossy Pixar-style iris + pupil + radial stroma +
 * top-lid AO shading + curved softbox window catchlights for close-ups.
 */
export function createIrisTexture(irisHex: string, maxAniso: number): THREE.CanvasTexture {
  const s = 512;
  const [c, ctx] = makeCanvas(s, s);
  const cx = s / 2;
  const cy = s / 2;

  ctx.clearRect(0, 0, s, s);

  // Soft outer feathered limbal ring
  const limb = ctx.createRadialGradient(cx, cy, s * 0.34, cx, cy, s * 0.48);
  limb.addColorStop(0, "#141418");
  limb.addColorStop(0.75, "#1E1B18");
  limb.addColorStop(1, "rgba(24,24,27,0)");
  ctx.fillStyle = limb;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Multi-tone radiant iris gradient (bright inner halo around lower pupil!)
  const irisGrad = ctx.createRadialGradient(cx, cy + s * 0.08, s * 0.14, cx, cy, s * 0.43);
  irisGrad.addColorStop(0.0, "#FEF3C7");
  irisGrad.addColorStop(0.24, irisHex);
  irisGrad.addColorStop(0.76, "#1C1917");
  irisGrad.addColorStop(1.0, "#09090B");
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.43, 0, Math.PI * 2);
  ctx.fill();

  // Lacy sunlit lower-iris caustic crescent
  const caustic = ctx.createRadialGradient(cx, cy + s * 0.22, s * 0.04, cx, cy + s * 0.18, s * 0.26);
  caustic.addColorStop(0, "rgba(255,255,255,0.48)");
  caustic.addColorStop(0.6, "rgba(255,255,255,0.12)");
  caustic.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = caustic;
  ctx.beginPath();
  ctx.arc(cx, cy + s * 0.15, s * 0.28, 0, Math.PI * 2);
  ctx.fill();

  // Fine radial iris stroma fibers
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.18)";
    ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * s * 0.20, cy + Math.sin(a) * s * 0.20);
    ctx.lineTo(cx + Math.cos(a) * s * 0.40, cy + Math.sin(a) * s * 0.40);
    ctx.stroke();
  }

  // Deep velvety pupil
  ctx.fillStyle = "#08080A";
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.215, 0, Math.PI * 2);
  ctx.fill();

  // Subtle curved top-eyelid ambient occlusion shadow
  const topAO = ctx.createLinearGradient(0, cy - s * 0.44, 0, cy + s * 0.05);
  topAO.addColorStop(0, "rgba(0,0,0,0.42)");
  topAO.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = topAO;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.44, 0, Math.PI * 2);
  ctx.fill();

  // Crisp studio window primary catchlight + warm secondary bounce dot
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.ellipse(cx - s * 0.13, cy - s * 0.14, s * 0.095, s * 0.075, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.88;
  ctx.beginPath();
  ctx.arc(cx + s * 0.13, cy + s * 0.13, s * 0.044, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  ctx.arc(cx - s * 0.02, cy - s * 0.21, s * 0.022, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  return finalizeColorTex(c, maxAniso, 1, 1, true);
}

/** Soft feathered cheek blush texture for organic Disney/Pixar warmth */
export function createCheekBlushTexture(colorHex: string): THREE.CanvasTexture {
  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  ctx.clearRect(0, 0, s, s);
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.04, s / 2, s / 2, s * 0.48);
  g.addColorStop(0, colorHex);
  g.addColorStop(0.55, colorHex + "66");
  g.addColorStop(1, colorHex + "00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSoftShadowTexture(): THREE.CanvasTexture {
  const s = 128;
  const [c, ctx] = makeCanvas(s, s);
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.04, s / 2, s / 2, s * 0.49);
  g.addColorStop(0, "rgba(16, 10, 6, 0.78)");
  g.addColorStop(0.28, "rgba(16, 10, 6, 0.50)");
  g.addColorStop(0.62, "rgba(16, 10, 6, 0.18)");
  g.addColorStop(1, "rgba(16, 10, 6, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBokehMoteTexture(): THREE.CanvasTexture {
  const s = 64;
  const [c, ctx] = makeCanvas(s, s);
  const g = ctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s * 0.48);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.38, "rgba(255,248,220,0.48)");
  g.addColorStop(1, "rgba(255,248,220,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp woven striped canvas texture for market awnings & beach umbrellas */
export function createStripedAwningTextures(
  stripeA: string,
  stripeB: string,
  maxAniso: number
): PairedPbrTextures {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const [bc, bCtx] = makeCanvas(w, h);

  const count = 8;
  const sw = w / count;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
    ctx.fillRect(i * sw, 0, sw, h);
    bCtx.fillStyle = i % 2 === 0 ? "#8C8C8C" : "#787878";
    bCtx.fillRect(i * sw, 0, sw, h);
  }

  // Subtle woven linen canvas crosshatch
  ctx.fillStyle = "rgba(0,0,0,0.045)";
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h);

  bCtx.fillStyle = "rgba(255,255,255,0.09)";
  for (let y = 0; y < h; y += 4) bCtx.fillRect(0, y, w, 2);

  // Warm sun-faded shading along top fold
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, "rgba(0,0,0,0.12)");
  shade.addColorStop(0.55, "rgba(255,255,255,0.06)");
  shade.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  return {
    map: finalizeColorTex(c, maxAniso, 1, 1),
    bumpMap: finalizeDataTex(bc, maxAniso, 1, 1),
  };
}

/** Sun-baked Mediterranean / East-African weathered stucco plaster wall */
export function createStuccoTextures(baseHex: string, maxAniso: number, seed = 313): PairedPbrTextures {
  const s = 1024;
  const [c, ctx] = makeCanvas(s, s);
  const [bc, bCtx] = makeCanvas(s, s);
  const rand = seededRand(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, s, s);

  // Subtle warm plaster blotches
  for (let i = 0; i < 90; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 24 + rand() * 75;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const light = rand() > 0.5;
    g.addColorStop(0, light ? "rgba(255,248,230,0.11)" : "rgba(70,40,20,0.09)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);

    const bv = light ? "rgba(165,165,165,0.22)" : "rgba(96,96,96,0.22)";
    bCtx.fillStyle = bv;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.65, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Ground-level warm weathering/ambient occlusion band
  const ao = ctx.createLinearGradient(0, s * 0.72, 0, s);
  ao.addColorStop(0, "rgba(60,35,18,0)");
  ao.addColorStop(1, "rgba(60,35,18,0.26)");
  ctx.fillStyle = ao;
  ctx.fillRect(0, s * 0.72, s, s * 0.28);

  // Fine sand-grain speckle
  for (let i = 0; i < 3600; i++) {
    const x = rand() * s;
    const y = rand() * s;
    ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.09)" : "rgba(50,30,15,0.08)";
    ctx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = rand() > 0.5 ? "rgba(148,148,148,0.3)" : "rgba(105,105,105,0.3)";
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: finalizeColorTex(c, maxAniso, 1, 1),
    bumpMap: finalizeDataTex(bc, maxAniso, 1, 1),
  };
}

/** Hand-painted vintage wooden market signboard texture */
export function createMarketSignTexture(title: string, subtitle: string, bgHex: string, textHex: string): THREE.CanvasTexture {
  const w = 1024;
  const h = 384;
  const [c, ctx] = makeCanvas(w, h);

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);

  // Warm painted double border
  ctx.strokeStyle = textHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(26, 26, w - 52, h - 52);
  ctx.lineWidth = 4.5;
  ctx.strokeRect(46, 46, w - 92, h - 92);

  // Corner decorative dots
  const corners = [
    [70, 70],
    [w - 70, 70],
    [70, h - 70],
    [w - 70, h - 70],
  ];
  ctx.fillStyle = textHex;
  corners.forEach(([cx, cy]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = 'bold 104px "Fraunces", Georgia, serif';
  ctx.fillText(title, w / 2, h * 0.44);

  ctx.globalAlpha = 0.88;
  ctx.font = '600 46px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, w / 2, h * 0.74);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Slatted weathered timber crate texture */
export function createWoodCrateTextures(maxAniso: number): PairedPbrTextures {
  const s = 512;
  const [c, ctx] = makeCanvas(s, s);
  const [bc, bCtx] = makeCanvas(s, s);
  const rand = seededRand(515);

  ctx.fillStyle = "#5C3A1E";
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = "#242424";
  bCtx.fillRect(0, 0, s, s);

  const slats = 4;
  const sh = s / slats;
  for (let i = 0; i < slats; i++) {
    const y0 = i * sh + 5;
    const h = sh - 10;
    const base = Math.floor(156 + (rand() - 0.5) * 26);
    ctx.fillStyle = `rgb(${base + 14}, ${base - 32}, ${base - 76})`;
    ctx.fillRect(0, y0, s, h);
    bCtx.fillStyle = "#A0A0A0";
    bCtx.fillRect(0, y0, s, h);

    for (let g = 0; g < 16; g++) {
      const gy = y0 + rand() * h;
      ctx.strokeStyle = "rgba(62,32,12,0.18)";
      ctx.lineWidth = 1 + rand() * 1.5;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(s, gy + (rand() - 0.5) * 4);
      ctx.stroke();
    }
    // Iron nail heads on slat ends
    ctx.fillStyle = "#292524";
    [16, s - 16].forEach((nx) => {
      ctx.beginPath();
      ctx.arc(nx, y0 + h / 2, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return {
    map: finalizeColorTex(c, maxAniso, 1, 1),
    bumpMap: finalizeDataTex(bc, maxAniso, 1, 1),
  };
}

export function createWoodCounterTextures(maxAniso: number): PairedPbrTextures {
  const w = 1024;
  const h = 1024;
  const [c, ctx] = makeCanvas(w, h);
  const [bc, bCtx] = makeCanvas(w, h);
  const [rc, rCtx] = makeCanvas(w, h);
  const rand = seededRand(404);

  const plankH = h / 6;
  for (let p = 0; p < 6; p++) {
    const y0 = p * plankH;
    const tone = Math.floor(156 + (rand() - 0.5) * 32);
    ctx.fillStyle = `rgb(${tone + 28}, ${tone - 14}, ${tone - 62})`;
    ctx.fillRect(0, y0, w, plankH);

    bCtx.fillStyle = `rgb(${128 + Math.floor((rand() - 0.5) * 18)},128,128)`;
    bCtx.fillRect(0, y0, w, plankH);

    const rv = Math.floor(110 + (rand() - 0.5) * 28);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y0, w, plankH);

    for (let i = 0; i < 48; i++) {
      const gy = y0 + rand() * plankH;
      ctx.strokeStyle = rand() > 0.38 ? "rgba(85,45,15,0.18)" : "rgba(255,235,205,0.14)";
      ctx.lineWidth = 1 + rand() * 2.6;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(w * 0.33, gy + (rand() - 0.5) * 12, w * 0.66, gy + (rand() - 0.5) * 12, w, gy);
      ctx.stroke();

      bCtx.strokeStyle = "rgba(88,88,88,0.34)";
      bCtx.lineWidth = 1.5;
      bCtx.stroke();
    }
    ctx.fillStyle = "rgba(52, 24, 8, 0.52)";
    ctx.fillRect(0, y0, w, 2);
    bCtx.fillStyle = "#2E2E2E";
    bCtx.fillRect(0, y0, w, 3);
  }
  return {
    map: finalizeColorTex(c, maxAniso, 3, 2),
    bumpMap: finalizeDataTex(bc, maxAniso, 3, 2),
    roughnessMap: finalizeDataTex(rc, maxAniso, 3, 2),
  };
}

/** Staggered warm European walnut wood floor planks with natural seams & grain variation */
export function createCafeFloorTextures(maxAniso: number): PairedPbrTextures {
  const w = 1024;
  const h = 1024;
  const [c, ctx] = makeCanvas(w, h);
  const [bc, bCtx] = makeCanvas(w, h);
  const [rc, rCtx] = makeCanvas(w, h);
  const rand = seededRand(818);

  const cols = 8;
  const colW = w / cols;
  const boardH = h / 2;

  for (let col = 0; col < cols; col++) {
    const offset = (col % 2) * (boardH * 0.5) + ((col % 3) - 1) * 44;
    for (let row = -1; row <= 2; row++) {
      const x0 = col * colW;
      const y0 = row * boardH + offset;
      const shift = Math.floor((rand() - 0.5) * 34);
      const r = Math.min(185, Math.max(82, 132 + shift));
      const g = Math.min(140, Math.max(54, 92 + Math.floor(shift * 0.72)));
      const b = Math.min(98, Math.max(32, 60 + Math.floor(shift * 0.52)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x0, y0, colW, boardH);

      bCtx.fillStyle = `rgb(${128 + Math.floor((rand() - 0.5) * 20)},128,128)`;
      bCtx.fillRect(x0, y0, colW, boardH);

      const rv = Math.floor(96 + (rand() - 0.5) * 36);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x0, y0, colW, boardH);

      for (let gIdx = 0; gIdx < 26; gIdx++) {
        const gx = x0 + rand() * colW;
        ctx.strokeStyle = rand() > 0.42 ? "rgba(52,28,12,0.16)" : "rgba(218,175,130,0.12)";
        ctx.lineWidth = 1 + rand() * 1.8;
        ctx.beginPath();
        ctx.moveTo(gx, y0);
        ctx.bezierCurveTo(
          gx + (rand() - 0.5) * 10,
          y0 + boardH * 0.35,
          gx + (rand() - 0.5) * 10,
          y0 + boardH * 0.7,
          gx,
          y0 + boardH
        );
        ctx.stroke();

        bCtx.strokeStyle = "rgba(84,84,84,0.28)";
        bCtx.lineWidth = 1.2;
        bCtx.stroke();
      }

      // Subtle bevel seams between planks
      ctx.strokeStyle = "rgba(38,18,6,0.48)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x0 + 1, y0 + 1, colW - 2, boardH - 2);
      bCtx.strokeStyle = "#3A3A3A";
      bCtx.lineWidth = 2.5;
      bCtx.strokeRect(x0 + 1, y0 + 1, colW - 2, boardH - 2);
    }
  }

  return {
    map: finalizeColorTex(c, maxAniso, 3, 3),
    bumpMap: finalizeDataTex(bc, maxAniso, 3, 3),
    roughnessMap: finalizeDataTex(rc, maxAniso, 3, 3),
  };
}

export function createTileWallTexture(maxAniso: number): PairedPbrTextures {
  const s = 1024;
  const [c, ctx] = makeCanvas(s, s);
  const [bc, bCtx] = makeCanvas(s, s);
  ctx.fillStyle = "#DDD3C2";
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = "#484848";
  bCtx.fillRect(0, 0, s, s);

  const cols = 4;
  const rows = 8;
  const tw = s / cols;
  const th = s / rows;
  const rand = seededRand(812);
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : tw / 2;
    for (let col = -1; col <= cols; col++) {
      const x = col * tw + offset;
      const y = r * th;
      const lum = Math.floor(245 + (rand() - 0.5) * 12);
      ctx.fillStyle = `rgb(${lum}, ${lum - 4}, ${lum - 11})`;
      ctx.fillRect(x + 5, y + 5, tw - 10, th - 10);

      // Subtle hand-glazed bevel highlight on each tile
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.fillRect(x + 9, y + 9, tw - 18, 7);
      ctx.fillStyle = "rgba(180,165,145,0.22)";
      ctx.fillRect(x + 9, y + th - 16, tw - 18, 7);

      bCtx.fillStyle = "#C8C8C8";
      bCtx.fillRect(x + 7, y + 7, tw - 14, th - 14);
    }
  }
  return {
    map: finalizeColorTex(c, maxAniso, 3, 2),
    bumpMap: finalizeDataTex(bc, maxAniso, 3, 2),
  };
}

export function createSandTextures(maxAniso: number): PairedPbrTextures {
  const s = 1024;
  const [c, ctx] = makeCanvas(s, s);
  const [bc, bCtx] = makeCanvas(s, s);
  const rand = seededRand(777);

  ctx.fillStyle = "#EBD095";
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, s, s);

  for (let y = 0; y < s; y += 3) {
    const wave = Math.sin(y * 0.08) * 0.5 + 0.5;
    ctx.fillStyle = `rgba(194, 152, 92, ${wave * 0.17})`;
    ctx.fillRect(0, y, s, 3);
    const bv = Math.floor(104 + wave * 48);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, s, 3);
  }
  for (let i = 0; i < 12000; i++) {
    const x = rand() * s;
    const y = rand() * s;
    ctx.fillStyle = rand() > 0.45 ? "rgba(255,252,240,0.36)" : "rgba(155,112,60,0.22)";
    ctx.fillRect(x, y, 2.5, 2.5);
  }
  return {
    map: finalizeColorTex(c, maxAniso, 6, 6),
    bumpMap: finalizeDataTex(bc, maxAniso, 6, 6),
  };
}

/** Sun-warmed cinematic European / Swahili bazaar cobblestone street */
export function createCobbleTextures(maxAniso: number): PairedPbrTextures {
  const s = 1024;
  const [c, ctx] = makeCanvas(s, s);
  const [bc, bCtx] = makeCanvas(s, s);
  const [rc, rCtx] = makeCanvas(s, s);
  const rand = seededRand(909);

  // Sandy warm mortar base
  ctx.fillStyle = "#7D6F5B";
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = "#2A2A2A";
  bCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = "#D4D4D4";
  rCtx.fillRect(0, 0, s, s);

  const rows = 9;
  const cols = 7;
  const rw = s / cols;
  const rh = s / rows;
  for (let r = 0; r < rows; r++) {
    const ox = r % 2 === 0 ? 0 : rw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const x = col * rw + ox + 7;
      const y = r * rh + 7;
      const w = rw - 14;
      const h = rh - 14;
      const base = Math.floor(172 + (rand() - 0.5) * 46);
      const warm = Math.floor((rand() - 0.25) * 32);
      const gStone = ctx.createLinearGradient(x, y, x + w, y + h);
      gStone.addColorStop(0, `rgb(${base + warm + 10}, ${base + 2}, ${base - 14})`);
      gStone.addColorStop(1, `rgb(${base + warm - 14}, ${base - 16}, ${base - 32})`);
      ctx.fillStyle = gStone;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 24);
      ctx.fill();

      // Fine carved stone grain speckles
      for (let sp = 0; sp < 14; sp++) {
        ctx.fillStyle = rand() > 0.5 ? "rgba(255,248,235,0.14)" : "rgba(50,35,20,0.14)";
        ctx.fillRect(x + rand() * w, y + rand() * h, 4, 4);
      }

      const bv = Math.floor(178 + (rand() - 0.5) * 44);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.beginPath();
      bCtx.roundRect(x + 4, y + 4, w - 8, h - 8, 22);
      bCtx.fill();

      const rv = Math.floor(120 + rand() * 75);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.beginPath();
      rCtx.roundRect(x + 4, y + 4, w - 8, h - 8, 20);
      rCtx.fill();
    }
  }
  return {
    map: finalizeColorTex(c, maxAniso, 6, 5),
    bumpMap: finalizeDataTex(bc, maxAniso, 6, 5),
    roughnessMap: finalizeDataTex(rc, maxAniso, 6, 5),
  };
}
