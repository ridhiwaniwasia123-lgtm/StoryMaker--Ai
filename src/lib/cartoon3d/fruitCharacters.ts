import * as THREE from "three";
import { FRUIT_MAP, FruitId } from "../../types/cartoon";
import {
  createCheekBlushTexture,
  createFruitTextures,
  createIrisTexture,
  createWatermelonRindTextures,
} from "./textures";
import { applySubsurfaceFruitShader } from "./filmMaterials";

export interface LimbRig {
  upper: THREE.Group;
  lower: THREE.Group;
  end: THREE.Group;
  fingerGroups?: THREE.Group[];
  thumbGroup?: THREE.Group;
}

export interface FruitRig {
  id: FruitId;
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  headRig: THREE.Group;
  eyeL: THREE.Group;
  eyeR: THREE.Group;
  pupilL: THREE.Group;
  pupilR: THREE.Group;
  eyelidTopL: THREE.Mesh;
  eyelidTopR: THREE.Mesh;
  eyelidBotL: THREE.Mesh;
  eyelidBotR: THREE.Mesh;
  browL: THREE.Mesh;
  browR: THREE.Mesh;
  mouthGroup: THREE.Group;
  mouthInner: THREE.Mesh;
  mouthUpperLip: THREE.Mesh;
  mouthLowerLip: THREE.Mesh;
  mouthTeeth: THREE.Mesh;
  mouthTongue: THREE.Mesh;
  armL: LimbRig;
  armR: LimbRig;
  legL: LimbRig;
  legR: LimbRig;
  crownGroup?: THREE.Group;
  contactShadow: THREE.Mesh;
  hipY: number;
  headWorldOffsetY: number;
  heightApprox: number;
  baseMouthY: number;
  baseBrowY: number;
  baseLookTarget: THREE.Vector3;
}

interface OutfitPalette {
  jacket: number;
  jacketRough: number;
  shirt: number;
  pants: number;
  belt: number;
  shoe: number;
  shoeTrim: number;
  sleeveColor: number;
  hasLapels: boolean;
  hasScarfedTie: boolean;
  hasGlasses: boolean;
  hasShades: boolean;
  hasPendant: boolean;
  isVarsity: boolean;
  isOpenBlazer: boolean;
}

const OUTFITS: Record<FruitId, OutfitPalette> = {
  // Mango: Cream linen safari camp-collar overshirt, charcoal tailored trousers, cognac belt & white/cognac sneakers
  mango: {
    jacket: 0xf5efe2,
    jacketRough: 0.72,
    shirt: 0x334155,
    pants: 0x2c333d,
    belt: 0x7c431f,
    shoe: 0xf7f5f0,
    shoeTrim: 0x8b4a24,
    sleeveColor: 0xf5efe2,
    hasLapels: true,
    hasScarfedTie: false,
    hasGlasses: false,
    hasShades: false,
    hasPendant: false,
    isVarsity: false,
    isOpenBlazer: false,
  },
  // Banana: Teal varsity bomber jacket with cream sleeves, white crew tee, deep navy chinos & teal court sneakers
  banana: {
    jacket: 0x0f766e,
    jacketRough: 0.62,
    shirt: 0xfafaf9,
    pants: 0x1e293b,
    belt: 0x1c1917,
    shoe: 0xf8fafc,
    shoeTrim: 0x0f766e,
    sleeveColor: 0xf3ecdc,
    hasLapels: false,
    hasScarfedTie: false,
    hasGlasses: false,
    hasShades: false,
    hasPendant: false,
    isVarsity: true,
    isOpenBlazer: true,
  },
  // Watermelon: Olive relaxed linen blazer, ivory henley shirt, warm khaki trousers & mustard suede sneakers
  watermelon: {
    jacket: 0x4d5d43,
    jacketRough: 0.78,
    shirt: 0xf8f4ec,
    pants: 0xb69c77,
    belt: 0x5c3418,
    shoe: 0xd99b26,
    shoeTrim: 0x4d5d43,
    sleeveColor: 0x4d5d43,
    hasLapels: true,
    hasScarfedTie: false,
    hasGlasses: false,
    hasShades: false,
    hasPendant: false,
    isVarsity: false,
    isOpenBlazer: true,
  },
  // Orange: Coral-terracotta tailored cropped jacket, cream knit top, gold pendant, espresso trousers & burgundy court sneakers
  orange: {
    jacket: 0xc25438,
    jacketRough: 0.66,
    shirt: 0xfbf5ea,
    pants: 0x3b2c26,
    belt: 0x241712,
    shoe: 0xfaf7f2,
    shoeTrim: 0x991b1b,
    sleeveColor: 0xc25438,
    hasLapels: true,
    hasScarfedTie: false,
    hasGlasses: false,
    hasShades: false,
    hasPendant: true,
    isVarsity: false,
    isOpenBlazer: true,
  },
  // Apple: Slate-navy classic tailored blazer, crisp white shirt, crimson accent scarf, gray trousers & tortoiseshell eyeglasses
  apple: {
    jacket: 0x253247,
    jacketRough: 0.68,
    shirt: 0xfafafa,
    pants: 0x4b5563,
    belt: 0x1e1b18,
    shoe: 0x1f2937,
    shoeTrim: 0xf8fafc,
    sleeveColor: 0x253247,
    hasLapels: true,
    hasScarfedTie: true,
    hasGlasses: true,
    hasShades: false,
    hasPendant: false,
    isVarsity: false,
    isOpenBlazer: true,
  },
  // Pineapple: Matte-charcoal moto bomber jacket, sand turtleneck, stone trousers, sleek amber sneakers & aviator shades
  pineapple: {
    jacket: 0x1f2024,
    jacketRough: 0.42,
    shirt: 0xd6c4a4,
    pants: 0x57534e,
    belt: 0x18181b,
    shoe: 0x1c1917,
    shoeTrim: 0xd97706,
    sleeveColor: 0x1f2024,
    hasLapels: false,
    hasScarfedTie: false,
    hasGlasses: false,
    hasShades: true,
    hasPendant: true,
    isVarsity: false,
    isOpenBlazer: true,
  },
};

/**
 * Sleek, well-proportioned designer leather low-top sneaker / loafer
 * pivoted so the flat rubber outsole sits flush at local y = -0.14.
 */
function buildDesignerShoe(shoeColor: number, trimColor: number): THREE.Group {
  const g = new THREE.Group();
  const soleMat = new THREE.MeshPhysicalMaterial({ color: 0xebe8e0, roughness: 0.72, clearcoat: 0.08 });
  const upperMat = new THREE.MeshPhysicalMaterial({
    color: shoeColor,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.25,
    clearcoatRoughness: 0.45,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({ color: trimColor, roughness: 0.52, clearcoat: 0.14 });

  // Properly proportioned slim rubber outsole (bottom flush at y = -0.14, NO clown-slipper overhang)
  const soleShape = new THREE.Shape();
  soleShape.moveTo(-0.072, -0.095);
  soleShape.quadraticCurveTo(0, -0.125, 0.072, -0.095);
  soleShape.quadraticCurveTo(0.088, 0.02, 0.082, 0.11);
  soleShape.quadraticCurveTo(0.072, 0.195, 0, 0.20);
  soleShape.quadraticCurveTo(-0.072, 0.195, -0.082, 0.11);
  soleShape.quadraticCurveTo(-0.088, 0.02, -0.072, -0.095);
  const soleGeo = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 14,
  });
  soleGeo.rotateX(Math.PI / 2);
  soleGeo.computeVertexNormals();
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.set(0, -0.104, 0.0); // bottom sits flush at y = -0.14
  sole.castShadow = true;
  sole.receiveShadow = true;
  g.add(sole);

  // Sculpted leather upper hugging the outsole cleanly
  const upper = new THREE.Mesh(new THREE.SphereGeometry(0.088, 22, 16), upperMat);
  upper.scale.set(0.92, 0.72, 1.56);
  upper.position.set(0, -0.058, 0.034);
  upper.castShadow = true;
  upper.receiveShadow = true;
  g.add(upper);

  // Slightly raised sculpted heel counter so side profile reads like a real sneaker/oxford
  const heel = new THREE.Mesh(new THREE.CylinderGeometry(0.071, 0.076, 0.09, 18), upperMat);
  heel.position.set(0, -0.062, -0.046);
  heel.castShadow = true;
  g.add(heel);

  // Smooth ankle collar lip
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.016, 10, 20), trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, -0.014, -0.028);
  g.add(collar);

  // Clean subtle toe-cap stitch & flat laces
  [0.045, 0.082].forEach((lz, idx) => {
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.009, 0.014), soleMat);
    lace.position.set(0, -0.008 - idx * 0.013, lz);
    lace.rotation.x = 0.28;
    g.add(lace);
  });

  return g;
}

/**
 * Refined, natural, slender sculpted hand with articulated finger & thumb curl pivots
 * so characters gesture expressively during dialogue, wave cleanly, and curl fingers while walking.
 */
function buildNaturalHand(skinHex: string, side: -1 | 1): {
  hand: THREE.Group;
  fingerGroups: THREE.Group[];
  thumbGroup: THREE.Group;
} {
  const hand = new THREE.Group();
  // Satin-matte organic skin finish (eliminates shiny red plastic sausage appearance!)
  const handMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(skinHex).multiplyScalar(0.92),
    roughness: 0.56,
    metalness: 0.0,
    clearcoat: 0.08,
    sheen: 0.18,
    sheenRoughness: 0.72,
  });

  // Sleek slightly flattened palm tapering gently from wrist
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.056, 18, 14), handMat);
  palm.scale.set(0.9, 1.12, 0.50);
  palm.position.set(0, -0.052, 0);
  palm.castShadow = true;
  hand.add(palm);

  // 4 slender tapered fingers with natural arc spacing & resting knuckle curl
  const xs = [-0.036, -0.013, 0.012, 0.035];
  const lens = [0.072, 0.086, 0.082, 0.062];
  const baseRads = [0.0115, 0.0122, 0.0118, 0.0102];
  const fingerGroups: THREE.Group[] = [];
  xs.forEach((fx, i) => {
    const knuckle = new THREE.Group();
    knuckle.position.set(fx, -0.092, 0.005);
    knuckle.rotation.z = fx * -1.45;
    // Slight natural tapered finger cylinder + rounded fingertip
    const fg = new THREE.Mesh(
      new THREE.CylinderGeometry(baseRads[i] * 0.72, baseRads[i], lens[i], 10),
      handMat
    );
    fg.position.set(0, -lens[i] * 0.48, 0.002);
    fg.castShadow = true;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(baseRads[i] * 0.72, 8, 8), handMat);
    tip.position.set(0, -lens[i] * 0.96, 0.002);
    knuckle.add(fg, tip);
    hand.add(knuckle);
    fingerGroups.push(knuckle);
  });

  // Naturally seated opposable thumb
  const thumbGroup = new THREE.Group();
  thumbGroup.position.set(-side * 0.044, -0.046, 0.012);
  thumbGroup.rotation.z = side * 0.62;
  const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0135, 0.056, 10), handMat);
  thumb.position.set(-side * 0.008, -0.025, 0.01);
  thumb.rotation.x = 0.2;
  thumb.castShadow = true;
  const thumbTip = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 8, 8), handMat);
  thumbTip.position.set(-side * 0.008, -0.053, 0.016);
  thumbGroup.add(thumb, thumbTip);
  hand.add(thumbGroup);

  return { hand, fingerGroups, thumbGroup };
}

/** Stylish tailored jacket sleeve arm with seamless shoulder/elbow/wrist transitions */
function buildTailoredArm(
  sleeveColor: number,
  jacketRough: number,
  skinColor: string,
  trimColor: number,
  side: -1 | 1
): LimbRig {
  const sleeveMat = new THREE.MeshPhysicalMaterial({
    color: sleeveColor,
    roughness: Math.max(0.68, jacketRough),
    sheen: 0.42,
    sheenRoughness: 0.78,
  });
  const cuffMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.68 });
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(skinColor).multiplyScalar(0.92),
    roughness: 0.56,
    clearcoat: 0.08,
  });

  const upper = new THREE.Group();
  // Smooth tailored shoulder head seated snugly into the sloping torso shoulder
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.096, 18, 14), sleeveMat);
  shoulder.scale.set(0.95, 1.02, 0.95);
  shoulder.castShadow = true;
  upper.add(shoulder);

  const upperMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.34, 18), sleeveMat);
  upperMesh.position.set(0, -0.17, 0);
  upperMesh.castShadow = true;
  upper.add(upperMesh);

  const lower = new THREE.Group();
  lower.position.set(0, -0.335, 0);
  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 12), sleeveMat);
  lower.add(elbow);

  const lowerMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.054, 0.31, 18), sleeveMat);
  lowerMesh.position.set(0, -0.155, 0);
  lowerMesh.castShadow = true;
  lower.add(lowerMesh);

  // Subtle recessed shirt cuff peeking smoothly from tailored sleeve hem
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.048, 0.032, 16), cuffMat);
  cuff.position.set(0, -0.31, 0);
  lower.add(cuff);

  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.042, 12), skinMat);
  wrist.position.set(0, -0.332, 0);
  lower.add(wrist);

  const end = new THREE.Group();
  end.position.set(0, -0.345, 0);
  const builtHand = buildNaturalHand(skinColor, side);
  end.add(builtHand.hand);
  lower.add(end);

  upper.add(lower);
  return {
    upper,
    lower,
    end,
    fingerGroups: builtHand.fingerGroups,
    thumbGroup: builtHand.thumbGroup,
  };
}

/** Tailored slim-tapered trousers leg leading flush to designer sneakers at y = 0 */
function buildTailoredLeg(pantsColor: number, shoeColor: number, shoeTrim: number): LimbRig {
  const pantsMat = new THREE.MeshPhysicalMaterial({
    color: pantsColor,
    roughness: 0.78,
    sheen: 0.25,
    sheenRoughness: 0.75,
  });

  const upper = new THREE.Group();
  const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 12), pantsMat);
  upper.add(hipCap);

  const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.088, 0.42, 18), pantsMat);
  thigh.position.set(0, -0.21, 0);
  thigh.castShadow = true;
  thigh.receiveShadow = true;
  upper.add(thigh);

  const lower = new THREE.Group();
  lower.position.set(0, -0.42, 0);
  const knee = new THREE.Mesh(new THREE.SphereGeometry(0.086, 14, 10), pantsMat);
  lower.add(knee);

  const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.072, 0.39, 18), pantsMat);
  shin.position.set(0, -0.195, 0);
  shin.castShadow = true;
  shin.receiveShadow = true;
  lower.add(shin);

  // Subtle tailored trouser hem cuff
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.014, 8, 18), pantsMat);
  hem.rotation.x = Math.PI / 2;
  hem.position.set(0, -0.37, 0);
  lower.add(hem);

  const end = new THREE.Group();
  end.position.set(0, -0.41, 0);
  end.add(buildDesignerShoe(shoeColor, shoeTrim));
  lower.add(end);

  upper.add(lower);
  return { upper, lower, end };
}

/** Smooth subdivided curved botanical leaf with zero triangular flat facets */
function createRefinedLeaf(colorHex: number, length: number, width: number, arch = 0.14): THREE.Group {
  const leafGroup = new THREE.Group();
  const segU = 8;
  const segV = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = base stem, 1 = pointed tip
    const halfW = Math.sin(Math.pow(v, 0.72) * Math.PI) * width * (1 - 0.15 * v);
    const y = v * length;
    const baseZ = Math.sin(v * Math.PI) * arch * 0.25 - v * v * arch;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // 0..1 across width
      const s = (u - 0.5) * 2; // -1..1
      const x = s * halfW;
      // Gentle natural V-trough midrib curvature
      const z = baseZ + Math.abs(s) * width * 0.18;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.36,
    clearcoat: 0.38,
    side: THREE.DoubleSide,
  });
  applySubsurfaceFruitShader(mat, 0x65a30d, 0.22);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  leafGroup.add(mesh);
  return leafGroup;
}

/**
 * Builds the stylish tailored jacket/shirt/belt torso connecting hips smoothly to the neck & fruit head.
 */
function buildStylishTorso(outfit: OutfitPalette): THREE.Group {
  const g = new THREE.Group();
  const jacketMat = new THREE.MeshPhysicalMaterial({
    color: outfit.jacket,
    roughness: Math.max(0.72, outfit.jacketRough),
    sheen: 0.45,
    sheenRoughness: 0.8,
  });
  const shirtMat = new THREE.MeshPhysicalMaterial({
    color: outfit.shirt,
    roughness: 0.72,
    sheen: 0.28,
  });
  const beltMat = new THREE.MeshPhysicalMaterial({ color: outfit.belt, roughness: 0.44, clearcoat: 0.22 });
  const buckleMat = new THREE.MeshPhysicalMaterial({ color: 0xc9a25e, metalness: 0.88, roughness: 0.24 });
  const pantsMat = new THREE.MeshPhysicalMaterial({ color: outfit.pants, roughness: 0.82, sheen: 0.24 });

  // Tailored trouser pelvis block
  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.242, 0.226, 0.22, 26), pantsMat);
  hips.scale.set(1.06, 1, 0.78);
  hips.position.y = 0.04;
  hips.castShadow = true;
  hips.receiveShadow = true;
  g.add(hips);

  // Leather belt + brushed brass buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.252, 0.249, 0.054, 26), beltMat);
  belt.scale.set(1.06, 1, 0.79);
  belt.position.y = 0.145;
  g.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.062, 0.022), buckleMat);
  buckle.position.set(0, 0.145, 0.202);
  g.add(buckle);

  // Sculpted continuous athletic torso with rounded sloping shoulders (NO flat cylinder lid!)
  const bodyPts: THREE.Vector2[] = [
    new THREE.Vector2(0.225, 0.14),
    new THREE.Vector2(0.244, 0.28),
    new THREE.Vector2(0.275, 0.46),
    new THREE.Vector2(0.296, 0.61),
    new THREE.Vector2(0.282, 0.69),
    new THREE.Vector2(0.235, 0.75),
    new THREE.Vector2(0.155, 0.785),
    new THREE.Vector2(0.102, 0.805),
  ];
  const bodyGeo = new THREE.LatheGeometry(bodyPts, 36);
  bodyGeo.scale(1.06, 1.0, 0.76);
  const bodyMesh = new THREE.Mesh(bodyGeo, outfit.isOpenBlazer ? jacketMat : shirtMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  g.add(bodyMesh);

  if (outfit.isOpenBlazer) {
    // Crisp white dress-shirt front bib strictly proud of the jacket chest curve (zero Z-fighting!)
    const bibShape = new THREE.Shape();
    bibShape.moveTo(-0.085, 0.77);
    bibShape.lineTo(0.085, 0.77);
    bibShape.lineTo(0.072, 0.56);
    bibShape.lineTo(0.048, 0.17);
    bibShape.lineTo(-0.048, 0.17);
    bibShape.lineTo(-0.072, 0.56);
    bibShape.closePath();
    const bibGeo = new THREE.ExtrudeGeometry(bibShape, { depth: 0.032, bevelEnabled: false, curveSegments: 8 });
    // Bend the shirt bib smoothly around the convex front chest profile
    const bp = bibGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i);
      const y = bp.getY(i);
      const tY = Math.max(0, Math.min(1, (y - 0.17) / 0.6));
      const chestZ = 0.18 + Math.sin(tY * Math.PI * 0.82) * 0.048;
      bp.setZ(i, bp.getZ(i) + chestZ - x * x * 1.15);
    }
    bibGeo.computeVertexNormals();
    const bibMesh = new THREE.Mesh(bibGeo, shirtMat);
    g.add(bibMesh);

    // Crisp tailored dress-shirt collar hugging the neck smoothly (zero floating gap!)
    const shirtCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.122, 0.068, 24), shirtMat);
    shirtCollar.position.set(0, 0.808, 0.0);
    g.add(shirtCollar);
  } else {
    // Buttoned camp shirt collar & front brass buttons
    const shirtCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.132, 0.065, 24), jacketMat);
    shirtCollar.position.set(0, 0.805, 0.0);
    g.add(shirtCollar);
    [0.26, 0.4, 0.54, 0.67].forEach((by) => {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.014, 10), buckleMat);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(0, by, 0.228);
      g.add(btn);
    });
  }

  // Softly wrapped tailored jacket collar behind neck
  const jCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.125, 0.022, 10, 26, Math.PI * 1.24),
    jacketMat
  );
  jCollar.rotation.x = Math.PI / 2 + 0.16;
  jCollar.rotation.z = -Math.PI * 0.12 + Math.PI;
  jCollar.position.set(0, 0.79, -0.006);
  g.add(jCollar);

  if (outfit.isVarsity) {
    const ribMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.75 });
    const collarRib = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.02, 10, 24), ribMat);
    collarRib.rotation.x = Math.PI / 2;
    collarRib.position.y = 0.795;
    g.add(collarRib);
    const hemRib = new THREE.Mesh(new THREE.TorusGeometry(0.242, 0.024, 8, 24), ribMat);
    hemRib.rotation.x = Math.PI / 2;
    hemRib.scale.set(1.06, 0.78, 1);
    hemRib.position.y = 0.165;
    g.add(hemRib);
  }

  if (outfit.hasLapels) {
    // Non-intersecting sculpted notch lapels seated cleanly strictly in front of the shirt bib edges
    [-1, 1].forEach((side) => {
      const lShape = new THREE.Shape();
      lShape.moveTo(side * 0.072, 0.77);
      lShape.lineTo(side * 0.132, 0.73);
      lShape.lineTo(side * 0.098, 0.56);
      lShape.lineTo(side * 0.056, 0.43);
      lShape.lineTo(side * 0.048, 0.45);
      lShape.lineTo(side * 0.072, 0.62);
      lShape.closePath();
      const lGeo = new THREE.ExtrudeGeometry(lShape, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 });
      const lp = lGeo.attributes.position;
      for (let i = 0; i < lp.count; i++) {
        const x = lp.getX(i);
        const y = lp.getY(i);
        const tY = Math.max(0, Math.min(1, (y - 0.17) / 0.6));
        const chestZ = 0.214 + Math.sin(tY * Math.PI * 0.82) * 0.044;
        lp.setZ(i, lp.getZ(i) + chestZ - x * x * 1.12);
      }
      lGeo.computeVertexNormals();
      const lapel = new THREE.Mesh(lGeo, jacketMat);
      g.add(lapel);
    });
  }

  if (outfit.hasScarfedTie) {
    // Crisp sculpted crimson silk tie lying cleanly on TOP of the white shirt bib (ZERO clipping!)
    const tieMat = new THREE.MeshPhysicalMaterial({ color: 0x991b1b, roughness: 0.48, sheen: 0.62, clearcoat: 0.18 });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), tieMat);
    knot.scale.set(0.95, 1.05, 0.7);
    knot.position.set(0, 0.742, 0.246);
    g.add(knot);

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.016, 0.73);
    bladeShape.lineTo(0.016, 0.73);
    bladeShape.lineTo(0.036, 0.42);
    bladeShape.lineTo(0, 0.36);
    bladeShape.lineTo(-0.036, 0.42);
    bladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.012, bevelEnabled: false });
    const tp = bladeGeo.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const y = tp.getY(i);
      const tY = Math.max(0, Math.min(1, (y - 0.17) / 0.6));
      const chestZ = 0.222 + Math.sin(tY * Math.PI * 0.82) * 0.048;
      tp.setZ(i, tp.getZ(i) + chestZ);
    }
    bladeGeo.computeVertexNormals();
    g.add(new THREE.Mesh(bladeGeo, tieMat));
  }

  if (outfit.hasPendant) {
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.007, 6, 20, Math.PI * 1.15), buckleMat);
    chain.position.set(0, 0.74, 0.13);
    chain.rotation.x = 0.92;
    chain.rotation.z = Math.PI * 0.92;
    const med = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.01, 14), buckleMat);
    med.rotation.x = Math.PI / 2;
    med.position.set(0, 0.56, 0.245);
    g.add(chain, med);
  }

  return g;
}

/**
 * Builds the elegantly proportioned, realistic fruit head sitting naturally atop a short sculpted neck.
 */
function buildFruitHead(
  fruitId: FruitId,
  maxAniso: number
): { headMeshGroup: THREE.Group; crownGroup?: THREE.Group; faceZ: number; faceY: number; neckColor: number } {
  const texSet = createFruitTextures(fruitId, maxAniso);
  const headMeshGroup = new THREE.Group();
  let crownGroup: THREE.Group | undefined;

  const skinMat = new THREE.MeshPhysicalMaterial({
    map: texSet.map,
    bumpMap: texSet.bumpMap,
    bumpScale: fruitId === "pineapple" ? 0.055 : fruitId === "orange" ? 0.025 : fruitId === "apple" ? 0.01 : 0.014,
    roughnessMap: texSet.roughnessMap,
    roughness: fruitId === "apple" ? 0.36 : fruitId === "mango" ? 0.32 : fruitId === "pineapple" ? 0.64 : 0.38,
    metalness: 0.0,
    clearcoat: fruitId === "apple" ? 0.56 : fruitId === "mango" ? 0.58 : fruitId === "watermelon" ? 0.68 : 0.38,
    clearcoatRoughness: fruitId === "apple" ? 0.24 : 0.3,
    sheen: fruitId === "apple" ? 0.08 : 0.18,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xfef3c7),
  });
  const sssSpec: Record<FruitId, [string, number]> = {
    mango: ["#FF9F1C", 0.38],
    banana: ["#FDE047", 0.24],
    watermelon: ["#FF2E5B", 0.48],
    orange: ["#FF6B1A", 0.4],
    apple: ["#9F1239", 0.22],
    pineapple: ["#F59E0B", 0.24],
  };
  applySubsurfaceFruitShader(skinMat, sssSpec[fruitId][0], sssSpec[fruitId][1]);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c3415, roughness: 0.86 });

  if (fruitId === "mango") {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const y = t * 0.68;
      const r = Math.max(0.012, Math.pow(Math.sin(t * Math.PI), 0.72) * 0.295 * (t < 0.45 ? 0.94 + t * 0.18 : 1.02 - (t - 0.45) * 0.18));
      pts.push(new THREE.Vector2(r, y));
    }
    const geo = new THREE.LatheGeometry(pts, 40);
    geo.scale(1.02, 1.0, 0.94);
    const mesh = new THREE.Mesh(geo, skinMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    headMeshGroup.add(mesh);

    crownGroup = new THREE.Group();
    crownGroup.position.set(0.02, 0.66, 0);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.12, 8), stemMat);
    stem.rotation.z = -0.25;
    stem.position.y = 0.05;
    const leaf = createRefinedLeaf(0x1e7f34, 0.32, 0.11, 0.12);
    leaf.position.set(0.02, 0.06, 0);
    leaf.rotation.set(0.45, 0.35, 1.08);
    crownGroup.add(stem, leaf);
    headMeshGroup.add(crownGroup);

    return { headMeshGroup, crownGroup, faceZ: 0.27, faceY: 0.35, neckColor: 0xd97706 };
  }

  if (fruitId === "banana") {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const y = t * 0.78;
      const r = Math.max(0.025, Math.sin(Math.pow(t, 0.85) * Math.PI) * 0.22 + (t > 0.1 && t < 0.9 ? 0.045 : 0));
      pts.push(new THREE.Vector2(r, y));
    }
    const geo = new THREE.LatheGeometry(pts, 36);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / 0.78;
      pos.setZ(i, pos.getZ(i) + Math.sin(t * Math.PI) * 0.07 - 0.02);
      pos.setX(i, pos.getX(i) + Math.pow(t - 0.5, 2) * -0.07);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, skinMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    headMeshGroup.add(mesh);

    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.052, 0.11, 10), stemMat);
    topCap.position.set(-0.02, 0.8, -0.01);
    topCap.rotation.z = 0.18;
    headMeshGroup.add(topCap);

    return { headMeshGroup, crownGroup, faceZ: 0.265, faceY: 0.42, neckColor: 0xd4a017 };
  }

  if (fruitId === "watermelon") {
    const rindTex = createWatermelonRindTextures(maxAniso);
    const rindMat = new THREE.MeshPhysicalMaterial({
      map: rindTex.map,
      bumpMap: rindTex.bumpMap,
      bumpScale: 0.015,
      roughnessMap: rindTex.roughnessMap,
      roughness: 0.36,
      clearcoat: 0.65,
    });
    const pithMat = new THREE.MeshStandardMaterial({ color: 0xecfccb, roughness: 0.62 });

    // Sculpted balanced rounded triangular head wedge
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(0, 0.68);
    wedgeShape.quadraticCurveTo(0.42, 0.32, 0.39, 0.09);
    wedgeShape.quadraticCurveTo(0, -0.06, -0.39, 0.09);
    wedgeShape.quadraticCurveTo(-0.42, 0.32, 0, 0.68);
    const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.045,
      bevelSegments: 6,
      curveSegments: 18,
    });
    wedgeGeo.translate(0, 0, -0.13);
    const uv = wedgeGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (uv.getX(i) + 0.45) / 0.9, (uv.getY(i) + 0.08) / 0.8);
    }
    const mesh = new THREE.Mesh(wedgeGeo, skinMat);
    mesh.position.y = 0.04;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    headMeshGroup.add(mesh);

    const pith = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.036, 10, 26, Math.PI * 0.78), pithMat);
    pith.rotation.z = Math.PI * 1.11;
    pith.position.set(0, 0.45, 0);
    pith.scale.set(1, 0.8, 3.6);
    headMeshGroup.add(pith);

    const rind = new THREE.Mesh(new THREE.TorusGeometry(0.475, 0.048, 12, 28, Math.PI * 0.82), rindMat);
    rind.rotation.z = Math.PI * 1.09;
    rind.position.set(0, 0.44, 0);
    rind.scale.set(1.02, 0.8, 3.7);
    rind.castShadow = true;
    headMeshGroup.add(rind);

    // Subtle delicate seeds placed cleanly outside the face eyes/mouth zone
    const seedMat = new THREE.MeshPhysicalMaterial({ color: 0x241005, roughness: 0.2, clearcoat: 0.9 });
    [
      [-0.22, 0.14, 0.18],
      [0.22, 0.14, 0.18],
      [-0.1, 0.54, 0.15],
      [0.1, 0.54, 0.15],
    ].forEach(([sx, sy, sz]) => {
      const sd = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), seedMat);
      sd.scale.set(0.65, 1.3, 0.45);
      sd.position.set(sx, sy, sz);
      headMeshGroup.add(sd);
    });

    crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.72, 0);
    const l1 = createRefinedLeaf(0x16a34a, 0.18, 0.07, 0.08);
    l1.rotation.set(0.3, 0, 0.7);
    const l2 = createRefinedLeaf(0x22c55e, 0.18, 0.07, 0.08);
    l2.rotation.set(0.3, 0, -0.7);
    crownGroup.add(l1, l2);
    headMeshGroup.add(crownGroup);

    return { headMeshGroup, crownGroup, faceZ: 0.22, faceY: 0.34, neckColor: 0x166534 };
  }

  if (fruitId === "orange") {
    const geo = new THREE.SphereGeometry(0.31, 42, 30);
    geo.scale(1.03, 0.96, 0.98);
    const mesh = new THREE.Mesh(geo, skinMat);
    mesh.position.y = 0.31;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    headMeshGroup.add(mesh);

    crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.6, 0);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.11, 8), stemMat);
    stem.position.y = 0.04;
    const leaf = createRefinedLeaf(0x15803d, 0.28, 0.1, 0.12);
    leaf.position.set(0.02, 0.04, 0);
    leaf.rotation.set(0.55, 0.25, -1.02);
    crownGroup.add(stem, leaf);
    headMeshGroup.add(crownGroup);

    return { headMeshGroup, crownGroup, faceZ: 0.295, faceY: 0.32, neckColor: 0xc2410c };
  }

  if (fruitId === "apple") {
    // Organic heart-like orchard apple silhouette: fuller upper shoulders, tapered base, crisp stem hollow
    const pts: THREE.Vector2[] = [];
    const steps = 34;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = bottom calyx, 1 = top stem cavity
      const a = t * Math.PI;
      // Wider shoulders near t ≈ 0.58–0.72, narrower graceful bottom near t ≈ 0.15–0.35
      const shoulder = 1.0 + 0.16 * Math.sin((t - 0.18) * Math.PI * 1.15);
      const r = Math.sin(a) * 0.318 * shoulder;
      let y = -Math.cos(a) * 0.305 + 0.31;
      // Gentle calyx indent at bottom
      if (t < 0.14) y += Math.pow((0.14 - t) / 0.14, 1.8) * 0.055;
      // Distinct natural stem cavity hollow at top
      if (t > 0.78) y -= Math.pow((t - 0.78) / 0.22, 1.65) * 0.12;
      pts.push(new THREE.Vector2(Math.max(0.012, r), y));
    }
    const geo = new THREE.LatheGeometry(pts, 56);
    // Subtle organic 5-lobe orchard apple irregularity so it feels real instead of a lathe toy
    const ap = geo.attributes.position;
    for (let i = 0; i < ap.count; i++) {
      const x = ap.getX(i);
      const y = ap.getY(i);
      const z = ap.getZ(i);
      const ang = Math.atan2(z, x);
      const lobe = 1.0 + Math.sin(ang * 5.0 + 0.4) * 0.016 * Math.sin(Math.min(1, y / 0.62) * Math.PI);
      ap.setX(i, x * lobe * 1.02);
      ap.setZ(i, z * lobe * 0.98);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, skinMat);
    // Rotate LatheGeometry UV seam cleanly to the back of the head (zero vertical seam on face!)
    mesh.rotation.y = Math.PI;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    headMeshGroup.add(mesh);

    crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.505, 0);
    // Slightly curved woody apple stem rising naturally out of cavity
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.02, 0),
      new THREE.Vector3(0.012, 0.07, -0.006),
      new THREE.Vector3(0.032, 0.16, -0.012),
    ]);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 10, 0.014, 8, false), stemMat);
    stem.castShadow = true;
    const leaf = createRefinedLeaf(0x1f6e33, 0.28, 0.088, 0.09);
    leaf.position.set(0.018, 0.11, -0.008);
    leaf.rotation.set(0.42, -0.32, -1.08);
    crownGroup.add(stem, leaf);
    headMeshGroup.add(crownGroup);

    return { headMeshGroup, crownGroup, faceZ: 0.348, faceY: 0.34, neckColor: 0x7f1219 };
  }

  // Pineapple: refined sculpted golden head + sleek swept crown tuft
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const y = t * 0.66;
    const r = Math.max(0.015, Math.pow(Math.sin(t * Math.PI), 0.58) * 0.28);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 38);
  const mesh = new THREE.Mesh(geo, skinMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  headMeshGroup.add(mesh);

  crownGroup = new THREE.Group();
  crownGroup.position.set(0, 0.62, 0);
  const tiers = [
    { count: 8, radius: 0.085, tilt: 0.72, len: 0.32, color: 0x15803d },
    { count: 6, radius: 0.045, tilt: 0.38, len: 0.38, color: 0x16a34a },
    { count: 4, radius: 0.02, tilt: 0.16, len: 0.42, color: 0x22c55e },
  ];
  tiers.forEach((tier, ti) => {
    for (let i = 0; i < tier.count; i++) {
      const a = (i / tier.count) * Math.PI * 2 + ti * 0.45;
      const blade = createRefinedLeaf(tier.color, tier.len, 0.056, 0.14);
      blade.position.set(Math.sin(a) * tier.radius, ti * 0.025, Math.cos(a) * tier.radius);
      blade.rotation.y = a;
      blade.rotation.x = tier.tilt;
      crownGroup!.add(blade);
    }
  });
  headMeshGroup.add(crownGroup);

  return { headMeshGroup, crownGroup, faceZ: 0.268, faceY: 0.34, neckColor: 0x92400e };
}

/**
 * Adds chic thin-framed eyeglasses or cool tinted aviator sunglasses.
 */
function buildEyewear(isShades: boolean): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshPhysicalMaterial({
    color: isShades ? 0xc9a25e : 0x3b2314,
    metalness: isShades ? 0.9 : 0.08,
    roughness: isShades ? 0.24 : 0.38,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: isShades ? 0x1e1610 : 0xdbeafe,
    transparent: true,
    opacity: isShades ? 0.72 : 0.11,
    roughness: 0.05,
    clearcoat: 1.0,
    depthWrite: false,
  });

  // Seated close to cheek/brow curvature; slim temples recede straight back without crossing front cheeks!
  [-1, 1].forEach((side) => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.0085, 8, 24), frameMat);
    rim.position.set(side * 0.102, 0.026, 0.044);
    rim.rotation.y = side * 0.12;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.074, 22), lensMat);
    lens.position.set(side * 0.102, 0.026, 0.045);
    lens.rotation.y = side * 0.12;

    const templeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.178, 0.028, 0.036),
      new THREE.Vector3(side * 0.215, 0.03, -0.055),
      new THREE.Vector3(side * 0.238, 0.022, -0.17),
    ]);
    const temple = new THREE.Mesh(new THREE.TubeGeometry(templeCurve, 10, 0.0055, 6, false), frameMat);
    g.add(rim, lens, temple);
  });

  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.052, 6), frameMat);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, 0.036, 0.054);
  g.add(bridge);

  return g;
}

/**
 * Builds an elegant, well-proportioned, stylishly outfitted 3D animated movie character rig
 * pivoted bottom-center at y = 0 so designer shoes sit flush on the stage floor.
 */
export function buildFruitCharacterRig(
  fruitId: FruitId,
  maxAniso: number,
  shadowTex: THREE.CanvasTexture
): FruitRig {
  const meta = FRUIT_MAP[fruitId];
  const outfit = OUTFITS[fruitId];
  const root = new THREE.Group();

  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.38, 1.02),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.014;
  root.add(contactShadow);

  // Elegant realistic hip height matching leg length (0.42 + 0.41 + 0.14 = 0.97)
  const hipY = 0.97;
  const pelvis = new THREE.Group();
  pelvis.position.set(0, hipY, 0);
  root.add(pelvis);

  const torso = new THREE.Group();
  pelvis.add(torso);

  const torsoMesh = buildStylishTorso(outfit);
  torso.add(torsoMesh);

  // Shorter, anatomically seated neck connecting tailored shirt collar smoothly to head base
  const built = buildFruitHead(fruitId, maxAniso);
  const neckMat = new THREE.MeshPhysicalMaterial({
    color: built.neckColor,
    roughness: 0.56,
    clearcoat: 0.08,
  });
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.11, 18), neckMat);
  neck.position.set(0, 0.855, 0);
  torso.add(neck);

  // ---- HEAD RIG (pivots cleanly at base of head for natural nods/turns/tilts) ----
  const headRig = new THREE.Group();
  headRig.position.set(0, 0.885, 0.006);
  torso.add(headRig);
  headRig.add(built.headMeshGroup);

  // Refined face rig nested flush on the front fruit surface
  const faceGroup = new THREE.Group();
  faceGroup.position.set(0, built.faceY, built.faceZ);
  headRig.add(faceGroup);

  const irisColor =
    fruitId === "mango"
      ? "#B45309"
      : fruitId === "banana"
        ? "#0284C7"
        : fruitId === "watermelon"
          ? "#15803D"
          : fruitId === "orange"
            ? "#C2410C"
            : fruitId === "apple"
              ? "#1D4ED8"
              : "#78350F";

  const eyeTex = createIrisTexture(irisColor, maxAniso);
  const irisMat = new THREE.MeshPhysicalMaterial({
    map: eyeTex,
    transparent: true,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });
  const scleraMat = new THREE.MeshPhysicalMaterial({ color: 0xfefcf8, roughness: 0.12, clearcoat: 0.85 });
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.14,
    roughness: 0.015,
    clearcoat: 1.0,
    clearcoatRoughness: 0.01,
    depthWrite: false,
    envMapIntensity: 2.2,
  });
  const lidMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(meta.primaryColor).multiplyScalar(0.84),
    roughness: 0.4,
    clearcoat: 0.35,
  });
  const lashMat = new THREE.MeshStandardMaterial({ color: 0x1c120d, roughness: 0.5 });
  const browMat = new THREE.MeshStandardMaterial({ color: 0x2c1810, roughness: 0.65 });

  const makeEye = (side: -1 | 1) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.102, 0.032, -0.02);

    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.068, 22, 18), scleraMat);
    eyeball.scale.set(0.96, 1.04, 0.78);
    eyeGroup.add(eyeball);

    const pupilGroup = new THREE.Group();
    const irisGeo = new THREE.SphereGeometry(0.056, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.36);
    irisGeo.rotateX(Math.PI / 2);
    const iPos = irisGeo.attributes.position;
    const iUv = irisGeo.attributes.uv;
    const maxR = 0.056 * Math.sin(Math.PI * 0.36);
    for (let i = 0; i < iPos.count; i++) {
      iUv.setXY(i, (iPos.getX(i) / maxR) * 0.48 + 0.5, (iPos.getY(i) / maxR) * 0.48 + 0.5);
    }
    iUv.needsUpdate = true;
    const irisDisk = new THREE.Mesh(irisGeo, irisMat);
    irisDisk.position.z = 0.018;
    irisDisk.scale.set(0.96, 1.04, 0.94);
    pupilGroup.add(irisDisk);
    eyeGroup.add(pupilGroup);

    const cornea = new THREE.Mesh(new THREE.SphereGeometry(0.071, 18, 14), corneaMat);
    cornea.scale.set(0.96, 1.04, 0.8);
    eyeGroup.add(cornea);

    const topLid = new THREE.Mesh(new THREE.SphereGeometry(0.074, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), lidMat);
    topLid.scale.set(0.98, 1.05, 0.84);
    topLid.rotation.x = -1.25;
    eyeGroup.add(topLid);

    const botLid = new THREE.Mesh(new THREE.SphereGeometry(0.073, 18, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), lidMat);
    botLid.scale.set(0.98, 1.05, 0.84);
    botLid.rotation.x = 1.25;
    eyeGroup.add(botLid);

    // Subtle crisp natural upper lash line
    const lashCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.058, 0.044, 0.038),
      new THREE.Vector3(0, 0.064, 0.05),
      new THREE.Vector3(0.058, 0.044, 0.038),
    ]);
    eyeGroup.add(new THREE.Mesh(new THREE.TubeGeometry(lashCurve, 10, 0.008, 6, false), lashMat));

    // Slender, refined arched eyebrow
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.056, -0.008, 0),
      new THREE.Vector3(0, 0.015, 0.012),
      new THREE.Vector3(0.056, -0.01, -0.004),
    ]);
    const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 12, 0.011, 6, false), browMat);
    brow.position.set(side * 0.102, 0.132, 0.032);
    brow.rotation.z = -side * 0.06;
    faceGroup.add(eyeGroup, brow);

    return { eyeGroup, pupilGroup, topLid, botLid, brow };
  };

  const leftEye = makeEye(-1);
  const rightEye = makeEye(1);

  // Subtle natural warmth cheek tint (never loud clown circles!)
  const blushTex = createCheekBlushTexture(meta.cheekColor);
  const cheekMat = new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, opacity: 0.18, depthWrite: false });
  [-1, 1].forEach((s) => {
    const cheek = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.07), cheekMat);
    cheek.position.set(s * 0.155, -0.042, 0.008);
    cheek.rotation.y = s * 0.36;
    faceGroup.add(cheek);
  });

  // Refined subtle nose sitting flush on cheek plane
  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(0.019, 12, 10),
    new THREE.MeshPhysicalMaterial({ color: new THREE.Color(meta.primaryColor).multiplyScalar(0.95), roughness: 0.44, clearcoat: 0.25 })
  );
  nose.scale.set(0.92, 0.84, 1.05);
  nose.position.set(0, -0.022, 0.028);
  faceGroup.add(nose);

  // Chic eyewear for Apple (eyeglasses) and Pineapple (aviator shades)
  if (outfit.hasGlasses || outfit.hasShades) {
    faceGroup.add(buildEyewear(outfit.hasShades));
  }

  // ---- NATURAL CONTOURED 3D LIP-SYNC MOUTH (flush against apple cheek in profile!) ----
  const baseMouthY = -0.102;
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, baseMouthY, 0.008);

  const mouthInner = new THREE.Mesh(
    new THREE.SphereGeometry(0.062, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b0b0e, roughness: 0.9 })
  );
  mouthInner.scale.set(1.14, 0.28, 0.3);
  mouthGroup.add(mouthInner);

  const teethCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.042, 0.006, 0.012),
    new THREE.Vector3(0, 0.008, 0.018),
    new THREE.Vector3(0.042, 0.006, 0.012),
  ]);
  const mouthTeeth = new THREE.Mesh(
    new THREE.TubeGeometry(teethCurve, 12, 0.011, 6, false),
    new THREE.MeshPhysicalMaterial({ color: 0xfefefe, roughness: 0.22, clearcoat: 0.7 })
  );
  mouthGroup.add(mouthTeeth);

  const mouthTongue = new THREE.Mesh(
    new THREE.SphereGeometry(0.038, 12, 10),
    new THREE.MeshPhysicalMaterial({ color: 0xd94e64, roughness: 0.38, clearcoat: 0.35 })
  );
  mouthTongue.scale.set(1.1, 0.48, 0.65);
  mouthTongue.position.set(0, -0.02, 0.009);
  mouthGroup.add(mouthTongue);

  const lipMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(meta.primaryColor).multiplyScalar(0.58),
    roughness: 0.46,
    clearcoat: 0.2,
  });
  const upperLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.066, 0.014, 0.004),
    new THREE.Vector3(0, 0.019, 0.024),
    new THREE.Vector3(0.066, 0.014, 0.004),
  ]);
  const mouthUpperLip = new THREE.Mesh(new THREE.TubeGeometry(upperLipCurve, 14, 0.008, 6, false), lipMat);
  mouthGroup.add(mouthUpperLip);

  const lowerLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.064, 0.01, 0.004),
    new THREE.Vector3(0, -0.014, 0.024),
    new THREE.Vector3(0.064, 0.01, 0.004),
  ]);
  const mouthLowerLip = new THREE.Mesh(new THREE.TubeGeometry(lowerLipCurve, 14, 0.0095, 6, false), lipMat);
  mouthGroup.add(mouthLowerLip);

  faceGroup.add(mouthGroup);

  // ---- TAILORED ARMS & LEGS (shoulders tucked snugly into rounded blazer!) ----
  const armL = buildTailoredArm(outfit.sleeveColor, outfit.jacketRough, meta.limbColor, outfit.shoeTrim, -1);
  armL.upper.position.set(-0.258, 0.642, 0.0);
  torso.add(armL.upper);

  const armR = buildTailoredArm(outfit.sleeveColor, outfit.jacketRough, meta.limbColor, outfit.shoeTrim, 1);
  armR.upper.position.set(0.258, 0.642, 0.0);
  torso.add(armR.upper);

  const legL = buildTailoredLeg(outfit.pants, outfit.shoe, outfit.shoeTrim);
  legL.upper.position.set(-0.145, 0.0, 0);
  pelvis.add(legL.upper);

  const legR = buildTailoredLeg(outfit.pants, outfit.shoe, outfit.shoeTrim);
  legR.upper.position.set(0.145, 0.0, 0);
  pelvis.add(legR.upper);

  return {
    id: fruitId,
    root,
    pelvis,
    torso,
    headRig,
    eyeL: leftEye.eyeGroup,
    eyeR: rightEye.eyeGroup,
    pupilL: leftEye.pupilGroup,
    pupilR: rightEye.pupilGroup,
    eyelidTopL: leftEye.topLid,
    eyelidTopR: rightEye.topLid,
    eyelidBotL: leftEye.botLid,
    eyelidBotR: rightEye.botLid,
    browL: leftEye.brow,
    browR: rightEye.brow,
    mouthGroup,
    mouthInner,
    mouthUpperLip,
    mouthLowerLip,
    mouthTeeth,
    mouthTongue,
    armL,
    armR,
    legL,
    legR,
    crownGroup: built.crownGroup,
    contactShadow,
    hipY,
    headWorldOffsetY: hipY + 0.91 + built.faceY,
    heightApprox: hipY + 1.65,
    baseMouthY,
    baseBrowY: 0.132,
    baseLookTarget: new THREE.Vector3(0, hipY + 0.91 + built.faceY, 0),
  };
}
