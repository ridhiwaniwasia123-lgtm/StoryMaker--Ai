import * as THREE from "three";
import { CartoonStyleId } from "../../types/cartoon";
import {
  createCafeFloorTextures,
  createCobbleTextures,
  createMarketSignTexture,
  createSandTextures,
  createSoftShadowTexture,
  createStripedAwningTextures,
  createStuccoTextures,
  createTileWallTexture,
  createWoodCounterTextures,
  createWoodCrateTextures,
} from "./textures";
import { createAtmosphericSkyDome } from "./filmMaterials";

export interface BuiltEnvironment {
  group: THREE.Group;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  update: (timeSec: number) => void;
  dispose: () => void;
}

function makeSkyGradientTexture(topHex: string, midHex: string, botHex: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, topHex);
  g.addColorStop(0.52, midHex);
  g.addColorStop(1, botHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function createPalmTree(height: number, bendDir: number): { group: THREE.Group; frondsGroup: THREE.Group } {
  const group = new THREE.Group();
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(bendDir * 0.42, height * 0.34, 0.2),
    new THREE.Vector3(bendDir * 1.18, height * 0.72, 0.35),
    new THREE.Vector3(bendDir * 1.48, height, 0.14),
  ]);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a4e2d, roughness: 0.92, metalness: 0.0 });
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 20, 0.25, 12, false), trunkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  for (let i = 1; i <= 10; i++) {
    const p = trunkCurve.getPoint(i / 11);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.255 - i * 0.008, 0.028, 6, 12), trunkMat);
    ring.position.copy(p);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
  }

  const frondsGroup = new THREE.Group();
  frondsGroup.position.copy(trunkCurve.getPoint(1));

  // Coconut cluster
  const cocoMat = new THREE.MeshStandardMaterial({ color: 0x5c3415, roughness: 0.72 });
  for (let c = 0; c < 4; c++) {
    const a = (c / 4) * Math.PI * 2;
    const coco = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), cocoMat);
    coco.position.set(Math.cos(a) * 0.22, -0.15, Math.sin(a) * 0.22);
    frondsGroup.add(coco);
  }

  // Sculpted gracefully arching palm fronds
  const frondShape = new THREE.Shape();
  frondShape.moveTo(0, 0);
  frondShape.quadraticCurveTo(0.48, 0.85, 0.08, 2.55);
  frondShape.quadraticCurveTo(-0.48, 0.85, 0, 0);
  const frondGeo = new THREE.ExtrudeGeometry(frondShape, { depth: 0.02, bevelEnabled: false, curveSegments: 12 });
  const fp = frondGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const y = fp.getY(i);
    const t = Math.max(0, y / 2.55);
    fp.setZ(i, fp.getZ(i) - t * t * 0.92 + Math.abs(fp.getX(i)) * -0.18);
  }
  frondGeo.computeVertexNormals();

  const frondMatA = new THREE.MeshPhysicalMaterial({ color: 0x15803d, roughness: 0.48, clearcoat: 0.25, side: THREE.DoubleSide });
  const frondMatB = new THREE.MeshPhysicalMaterial({ color: 0x16a34a, roughness: 0.48, clearcoat: 0.25, side: THREE.DoubleSide });

  for (let f = 0; f < 9; f++) {
    const a = (f / 9) * Math.PI * 2;
    const frond = new THREE.Mesh(frondGeo, f % 2 === 0 ? frondMatA : frondMatB);
    frond.rotation.y = a;
    frond.rotation.x = 0.88 + (f % 3) * 0.18;
    frond.castShadow = true;
    frondsGroup.add(frond);
  }

  group.add(frondsGroup);
  return { group, frondsGroup };
}

function buildSunnyKitchen(scene: THREE.Scene, maxAniso: number, isSoftwareGl: boolean): BuiltEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const skyTex = makeSkyGradientTexture("#0EA5E9", "#BAE6FD", "#FEF3C7");
  disposables.push(skyTex);
  scene.background = new THREE.Color(0xf4ead7);
  scene.fog = null;

  const hemiLight = new THREE.HemisphereLight(0xfffaf0, 0x8f6239, 0.78);
  const keyLight = new THREE.DirectionalLight(0xfff3d1, 2.68);
  keyLight.position.set(5.5, 9.2, 6.4);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -8;
  keyLight.shadow.camera.right = 8;
  keyLight.shadow.camera.top = 8;
  keyLight.shadow.camera.bottom = -5;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.022;

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.96);
  rimLight.position.set(-5.2, 5.8, -5.8);

  // Rich butcher-block oak countertop with slight satin gloss & overhang edge
  const wood = createWoodCounterTextures(maxAniso);
  disposables.push(wood.map, wood.bumpMap);
  if (wood.roughnessMap) disposables.push(wood.roughnessMap);

  const counterMat = new THREE.MeshPhysicalMaterial({
    map: wood.map,
    bumpMap: wood.bumpMap,
    bumpScale: 0.022,
    roughnessMap: wood.roughnessMap,
    roughness: 0.42,
    metalness: 0.03,
    clearcoat: 0.28,
    clearcoatRoughness: 0.42,
  });
  const counter = new THREE.Mesh(new THREE.BoxGeometry(24, 0.42, 12), counterMat);
  counter.position.set(0, -0.21, 0.5);
  counter.receiveShadow = true;
  group.add(counter);

  const cabinet = new THREE.Mesh(
    new THREE.BoxGeometry(23.5, 2.6, 11.4),
    new THREE.MeshStandardMaterial({ color: 0x1e3a4c, roughness: 0.72 })
  );
  cabinet.position.set(0, -1.7, 0.5);
  group.add(cabinet);

  // Glossy hand-glazed subway tile backsplash
  const tiles = createTileWallTexture(maxAniso);
  disposables.push(tiles.map, tiles.bumpMap);
  const wallMat = new THREE.MeshPhysicalMaterial({
    map: tiles.map,
    bumpMap: tiles.bumpMap,
    bumpScale: 0.018,
    roughness: 0.26,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
  });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(26, 12, 0.4), wallMat);
  backWall.position.set(0, 5.6, -4.65);
  backWall.receiveShadow = true;
  group.add(backWall);

  // Recessed sunlit French window looking out at rolling cypress hills
  const winSky = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 4.6), new THREE.MeshBasicMaterial({ map: skyTex }));
  winSky.position.set(0, 3.65, -4.40);
  group.add(winSky);

  const hillMat = new THREE.MeshBasicMaterial({ color: 0x65a30d });
  const hillBackMat = new THREE.MeshBasicMaterial({ color: 0x84cc16 });
  const hillFar = new THREE.Mesh(new THREE.SphereGeometry(4.2, 20, 12), hillBackMat);
  hillFar.scale.set(1.6, 0.42, 0.1);
  hillFar.position.set(1.6, 1.8, -4.36);
  const hillNear = new THREE.Mesh(new THREE.SphereGeometry(3.4, 20, 12), hillMat);
  hillNear.scale.set(1.4, 0.36, 0.1);
  hillNear.position.set(-1.5, 1.55, -4.33);
  group.add(hillFar, hillNear);

  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  const winCloud = new THREE.Group();
  winCloud.position.set(-1.5, 4.4, -4.32);
  [-0.55, 0, 0.58].forEach((ox, idx) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(idx === 1 ? 0.52 : 0.36, 12, 10), cloudMat);
    puff.position.set(ox, idx === 1 ? 0.14 : 0, 0);
    puff.scale.set(1.2, 0.72, 0.25);
    winCloud.add(puff);
  });
  group.add(winCloud);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0xfefcf8, roughness: 0.46 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.65 });
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.32, 0.46), frameMat);
  frameTop.position.set(0, 6.0, -4.26);
  const frameBot = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.3, 0.62), frameMat);
  frameBot.position.set(0, 1.32, -4.18);
  const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.9, 0.46), frameMat);
  frameL.position.set(-3.2, 3.65, -4.26);
  const frameR = frameL.clone();
  frameR.position.x = 3.2;
  const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.4, 0.22), frameMat);
  mullionV.position.set(0, 3.65, -4.25);
  const mullionH = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.14, 0.22), frameMat);
  mullionH.position.set(0, 3.65, -4.25);
  const shutterL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 4.8, 0.16), shutterMat);
  shutterL.position.set(-3.82, 3.65, -4.22);
  const shutterR = shutterL.clone();
  shutterR.position.x = 3.82;
  group.add(frameTop, frameBot, frameL, frameR, mullionV, mullionH, shutterL, shutterR);

  // Floating walnut shelves flanking the window with jars, bowls & olive oil bottles
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });
  const bracketMat = new THREE.MeshStandardMaterial({ color: 0x292524, metalness: 0.78, roughness: 0.35 });
  [-5.6, 5.6].forEach((sx) => {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.9), shelfMat);
    shelf.position.set(sx, 3.4, -4.0);
    shelf.castShadow = true;
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.7), bracketMat);
    b1.position.set(sx - 1.0, 3.16, -4.05);
    const b2 = b1.clone();
    b2.position.x = sx + 1.0;
    group.add(shelf, b1, b2);
  });

  // Left shelf: ceramic bowls & spice jars
  [0x0f766e, 0xd97706, 0xe11d48].forEach((col, i) => {
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.62 + (i % 2) * 0.22, 18),
      new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.2, clearcoat: 0.85 })
    );
    jar.position.set(-6.3 + i * 0.72, 3.78 + (i % 2) * 0.11, -3.95);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.1, 16), shelfMat);
    lid.position.set(-6.3 + i * 0.72, 4.12 + (i % 2) * 0.22, -3.95);
    group.add(jar, lid);
  });

  // Right shelf: glass olive oil bottle + stacked stoneware plates
  const bottleMat = new THREE.MeshPhysicalMaterial({ color: 0x3f6212, roughness: 0.12, clearcoat: 1.0, transparent: true, opacity: 0.88 });
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.85, 16), bottleMat);
  bottle.position.set(5.1, 3.9, -3.95);
  const bNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.32, 12), bottleMat);
  bNeck.position.set(5.1, 4.46, -3.95);
  group.add(bottle, bNeck);
  for (let p = 0; p < 4; p++) {
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.34, 0.08, 22),
      new THREE.MeshPhysicalMaterial({ color: p % 2 === 0 ? 0xf5f5f4 : 0xfde68a, roughness: 0.22, clearcoat: 0.75 })
    );
    plate.position.set(6.15, 3.52 + p * 0.09, -3.95);
    group.add(plate);
  }

  // Brass rail + hanging gleaming copper pans under right shelf
  const copperMat = new THREE.MeshPhysicalMaterial({ color: 0xc2612b, metalness: 0.9, roughness: 0.2 });
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8), new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.85, roughness: 0.25 }));
  rail.rotation.z = Math.PI / 2;
  rail.position.set(5.6, 2.65, -4.2);
  group.add(rail);
  [-0.55, 0.55].forEach((ox, idx) => {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.7, 0.05), bracketMat);
    handle.position.set(5.6 + ox, 2.28, -4.2);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(idx === 0 ? 0.38 : 0.3, idx === 0 ? 0.38 : 0.3, 0.12, 22), copperMat);
    pan.rotation.x = Math.PI / 2;
    pan.position.set(5.6 + ox, 1.85, -4.18);
    group.add(handle, pan);
  });

  // Copper pendant lamps overhead
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfde68a, emissiveIntensity: 1.9 });
  [-4.1, 4.1].forEach((lx) => {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 3.2, 8), bracketMat);
    cord.position.set(lx, 7.6, -1.6);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.82, 0.56, 26, 1, true), copperMat);
    shade.position.set(lx, 5.9, -1.6);
    (shade.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), bulbMat);
    bulb.position.set(lx, 5.68, -1.6);
    group.add(cord, shade, bulb);
  });

  // Countertop ceramic jars & cutting board + potted lush basil herb
  const jarColors = [0x0f766e, 0xd97706, 0xfef3c7];
  jarColors.forEach((col, i) => {
    const jx = -5.1 + i * 0.92;
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.32, 0.78 + (i === 1 ? 0.24 : 0), 22),
      new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.2, clearcoat: 0.85 })
    );
    jar.position.set(jx, 0.39 + (i === 1 ? 0.12 : 0), -3.25);
    jar.castShadow = true;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.12, 20), shelfMat);
    lid.position.set(jx, 0.82 + (i === 1 ? 0.24 : 0), -3.25);
    group.add(jar, lid);
  });

  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.34, 0.7, 22),
    new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.85 })
  );
  pot.position.set(4.8, 0.35, -3.0);
  pot.castShadow = true;
  const potRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.06, 8, 22),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 })
  );
  potRim.rotation.x = Math.PI / 2;
  potRim.position.set(4.8, 0.68, -3.0);
  group.add(pot, potRim);

  const herbMat = new THREE.MeshPhysicalMaterial({ color: 0x15803d, roughness: 0.42, clearcoat: 0.35 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), herbMat);
    leaf.scale.set(0.85, 1.38, 0.35);
    leaf.position.set(4.8 + Math.cos(a) * 0.25, 0.88 + (i % 3) * 0.16, -3.0 + Math.sin(a) * 0.25);
    leaf.rotation.z = Math.cos(a) * 0.5;
    group.add(leaf);
  }

  const bounceLight = new THREE.PointLight(0xffdca8, 0.72, 16, 1.5);
  bounceLight.position.set(0, 0.9, 2.2);
  scene.add(group, hemiLight, keyLight, rimLight, bounceLight);

  return {
    group,
    keyLight,
    rimLight,
    hemiLight,
    update: (t: number) => {
      winCloud.position.x = -2.4 + ((t * 0.24) % 5.0);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

function buildTropicalBeach(scene: THREE.Scene, maxAniso: number, isSoftwareGl: boolean): BuiltEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const skyTex = makeSkyGradientTexture("#0369A1", "#38BDF8", "#FDE68A");
  disposables.push(skyTex);
  scene.background = new THREE.Color(0x0ea5e9);
  scene.fog = null;
  const skyDome = createAtmosphericSkyDome({
    zenithColor: 0x0369a1,
    midColor: 0x0ea5e9,
    horizonColor: 0xbae6fd,
    groundColor: 0x0284c7,
    sunColor: 0xfef08a,
    sunDir: new THREE.Vector3(10.5, 5.4, -36),
    sunGlowStrength: 0.24,
  });
  group.add(skyDome);

  const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0xb88940, 0.82);
  const keyLight = new THREE.DirectionalLight(0xfff0c9, 2.75);
  keyLight.position.set(8.0, 9.8, 6.2);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -9;
  keyLight.shadow.camera.right = 9;
  keyLight.shadow.camera.top = 9;
  keyLight.shadow.camera.bottom = -6;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.022;

  const rimLight = new THREE.DirectionalLight(0x67e8f9, 1.05);
  rimLight.position.set(-6.5, 5.2, -7.5);

  const sand = createSandTextures(maxAniso);
  disposables.push(sand.map, sand.bumpMap);
  const beachGeo = new THREE.PlaneGeometry(90, 56, 36, 26);
  beachGeo.rotateX(-Math.PI / 2);
  const bPos = beachGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const z = bPos.getZ(i);
    const x = bPos.getX(i);
    let y = 0;
    if (z < -4.2) y = Math.max(-0.55, (z + 4.2) * 0.045);
    else if (z > 4.2) y = (z - 4.2) * 0.02;
    y += Math.sin(x * 0.14) * 0.03;
    bPos.setY(i, y);
  }
  beachGeo.computeVertexNormals();
  const beach = new THREE.Mesh(
    beachGeo,
    new THREE.MeshStandardMaterial({ map: sand.map, bumpMap: sand.bumpMap, bumpScale: 0.045, roughness: 0.9 })
  );
  beach.receiveShadow = true;
  group.add(beach);

  // Glossy wet-sand reflection strip along shoreline
  const wetSand = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 2.8),
    new THREE.MeshPhysicalMaterial({
      color: 0xc2955c,
      roughness: 0.16,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.58,
    })
  );
  wetSand.rotation.x = -Math.PI / 2;
  wetSand.position.set(0, -0.02, -4.4);
  group.add(wetSand);

  // Animated turquoise ocean lagoon
  const oceanGeo = new THREE.PlaneGeometry(100, 48, 48, 26);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshPhysicalMaterial({
    color: 0x06b6d4,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.9,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.set(0, -0.05, -27);
  group.add(ocean);

  // Animated lapping white shoreline seafoam ribbon
  const foam = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 0.72),
    new THREE.MeshBasicMaterial({ color: 0xf0f9ff, transparent: true, opacity: 0.72 })
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(0, -0.01, -4.85);
  group.add(foam);

  // Distant lush volcanic island silhouette on horizon
  const islandMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.95 });
  const peak1 = new THREE.Mesh(new THREE.ConeGeometry(8.5, 4.6, 16), islandMat);
  peak1.scale.set(1.8, 1, 0.8);
  peak1.position.set(-14, 1.4, -36);
  const peak2 = new THREE.Mesh(new THREE.ConeGeometry(5.5, 3.0, 14), islandMat);
  peak2.scale.set(1.5, 1, 0.9);
  peak2.position.set(-6.5, 0.9, -37);
  group.add(peak1, peak2);

  // Crisp golden sun disc
  const sun = new THREE.Mesh(new THREE.SphereGeometry(2.3, 24, 20), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  sun.position.set(10.5, 5.4, -36);
  group.add(sun);

  // Three curved swaying palm trees framing the cove
  const palmL = createPalmTree(5.6, 0.78);
  palmL.group.position.set(-6.0, -0.02, -3.5);
  const palmR = createPalmTree(4.9, -0.72);
  palmR.group.position.set(6.4, -0.04, -5.2);
  const palmFar = createPalmTree(4.2, 0.55);
  palmFar.group.position.set(-8.8, -0.05, -7.2);
  group.add(palmL.group, palmR.group, palmFar.group);

  // Striped woven beach umbrella
  const umbTex = createStripedAwningTextures("#F97316", "#FEF9C3", maxAniso);
  disposables.push(umbTex.map, umbTex.bumpMap);
  const umbGroup = new THREE.Group();
  umbGroup.position.set(4.1, 0, -2.5);
  umbGroup.rotation.z = 0.22;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.8, 10), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 }));
  pole.position.y = 1.9;
  pole.castShadow = true;
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(2.25, 0.85, 16, 1, true),
    new THREE.MeshStandardMaterial({ map: umbTex.map, bumpMap: umbTex.bumpMap, roughness: 0.7, side: THREE.DoubleSide })
  );
  canopy.position.y = 3.65;
  canopy.castShadow = true;
  umbGroup.add(pole, canopy);
  group.add(umbGroup);

  // Colorful coral hibiscus bush beside boulders
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.86 });
  [
    { x: -6.8, z: -2.0, s: 0.92 },
    { x: -5.3, z: -4.9, s: 0.68 },
    { x: 5.7, z: -3.1, s: 0.82 },
  ].forEach((r) => {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r.s, 1), rockMat);
    rock.scale.set(1.25, 0.72, 1.0);
    rock.position.set(r.x, r.s * 0.28, r.z);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
  });

  // Glowing tiki bamboo torches on beach flank
  const flameMeshes: THREE.Mesh[] = [];
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.78 });
  [-4.6, 3.2].forEach((tx) => {
    const tPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.35, 10), bambooMat);
    tPole.position.set(tx, 1.17, -3.4);
    tPole.castShadow = true;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.07, 0.24, 10), bambooMat);
    cup.position.set(tx, 2.35, -3.4);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.34, 8),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    flame.position.set(tx, 2.6, -3.4);
    flameMeshes.push(flame);
    group.add(tPole, cup, flame);
  });

  const bounceLight = new THREE.PointLight(0xffe1a8, 0.72, 18, 1.5);
  bounceLight.position.set(0, 1.0, 2.8);
  scene.add(group, hemiLight, keyLight, rimLight, bounceLight);

  return {
    group,
    keyLight,
    rimLight,
    hemiLight,
    update: (t: number) => {
      const oPos = oceanGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < oPos.count; i++) {
        const x = oPos.getX(i);
        const z = oPos.getZ(i);
        oPos.setY(i, Math.sin(x * 0.26 + t * 1.85) * 0.14 + Math.cos(z * 0.32 + t * 1.35) * 0.1);
      }
      oPos.needsUpdate = true;
      oceanGeo.computeVertexNormals();

      foam.position.z = -4.85 + Math.sin(t * 1.45) * 0.32;
      (foam.material as THREE.MeshBasicMaterial).opacity = 0.52 + Math.sin(t * 1.45) * 0.22;

      palmL.frondsGroup.rotation.z = Math.sin(t * 1.15) * 0.05;
      palmR.frondsGroup.rotation.z = Math.cos(t * 1.05) * 0.052;
      palmFar.frondsGroup.rotation.z = Math.sin(t * 0.95 + 1.2) * 0.04;

      flameMeshes.forEach((fm, idx) => {
        fm.scale.y = 0.85 + Math.sin(t * 12 + idx * 2) * 0.22;
        fm.scale.x = 0.9 + Math.cos(t * 9 + idx) * 0.12;
      });
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Helper: Builds a rich animated-movie market stall with timber framing,
 * diagonal braces, striped woven canvas awning + scalloped valance,
 * slatted produce crates, heaped glossy fruits, and optional hanging bananas!
 */
function buildHeroMarketStall(
  awningTex: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture },
  crateTex: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture },
  producePalette: number[],
  signTex?: THREE.CanvasTexture,
  hangBananas = false
): THREE.Group {
  const stall = new THREE.Group();
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1f, roughness: 0.86 });
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTex.map, bumpMap: crateTex.bumpMap, bumpScale: 0.03, roughness: 0.88 });
  const awningMat = new THREE.MeshStandardMaterial({
    map: awningTex.map,
    bumpMap: awningTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });

  // Base wooden counter front with panel molding
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.08, 1.58), crateMat);
  base.position.y = 0.54;
  base.castShadow = true;
  base.receiveShadow = true;
  stall.add(base);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(3.56, 0.1, 1.72), timberMat);
  counterTop.position.y = 1.1;
  counterTop.receiveShadow = true;
  stall.add(counterTop);

  // Corner timber posts + diagonal knee braces
  [-1.52, 1.52].forEach((px) => {
    const postF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.25, 0.14), timberMat);
    postF.position.set(px, 1.62, 0.66);
    postF.castShadow = true;
    const postB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.55, 0.14), timberMat);
    postB.position.set(px, 1.78, -0.66);
    postB.castShadow = true;
    // Knee brace
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.72, 0.09), timberMat);
    brace.position.set(px * 0.84, 2.75, 0.66);
    brace.rotation.z = px > 0 ? 0.72 : -0.72;
    stall.add(postF, postB, brace);
  });

  // Sloped striped woven canvas awning roof + front valance fringe
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.1, 2.45), awningMat);
  roof.position.set(0, 3.38, 0.08);
  roof.rotation.x = 0.28;
  roof.castShadow = true;
  stall.add(roof);

  // Scalloped decorative front awning valance
  const valanceBar = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.32, 0.06), awningMat);
  valanceBar.position.set(0, 2.94, 1.24);
  stall.add(valanceBar);

  // Tilted overflowing slatted produce crates
  producePalette.forEach((col, ci) => {
    const cx = -1.04 + ci * 1.04;
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.36, 1.05), crateMat);
    crate.position.set(cx, 1.26, 0.15);
    crate.rotation.x = 0.24;
    crate.castShadow = true;
    crate.receiveShadow = true;
    stall.add(crate);

    // Glossy heaped mound of colorful fruits inside each crate
    const fMat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.28, clearcoat: 0.68, clearcoatRoughness: 0.22 });
    const positions: Array<[number, number, number]> = [
      [-0.24, 0.2, 0.22],
      [0, 0.2, 0.24],
      [0.24, 0.2, 0.22],
      [-0.22, 0.22, -0.05],
      [0.04, 0.24, -0.02],
      [0.26, 0.21, -0.08],
      [-0.1, 0.34, 0.06],
      [0.14, 0.33, 0.04],
    ];
    positions.forEach(([fx, fy, fz]) => {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 10), fMat);
      orb.position.set(cx + fx, 1.24 + fy, 0.15 + fz);
      orb.castShadow = true;
      stall.add(orb);
    });
  });

  // Hand-painted vintage wooden signboard overhead
  if (signTex) {
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 0.78, 0.1),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.62 })
    );
    board.position.set(0, 3.88, 0.56);
    board.castShadow = true;
    stall.add(board);
  }

  // Hanging golden banana bunches from front timber bar!
  if (hangBananas) {
    const bMat = new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.34, clearcoat: 0.32 });
    const bunch = new THREE.Group();
    bunch.position.set(1.22, 2.52, 0.72);
    for (let k = 0; k < 5; k++) {
      const ba = (k - 2) * 0.18;
      const banana = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.28, 6, 8), bMat);
      banana.position.set(Math.sin(ba) * 0.16, -0.14, Math.cos(ba) * 0.08);
      banana.rotation.z = -ba * 1.4;
      banana.rotation.x = 0.22;
      bunch.add(banana);
    }
    stall.add(bunch);
  }

  return stall;
}

/**
 * FEATURE HERO UPGRADE: Sunlit Animated-Movie Mediterranean / East-African Fruit Market
 * built with deep cobblestone streets, weathered stucco townhouses, arched doors,
 * shuttered windows, wrought-iron balconies overflowing with flowers, striped canvas stalls,
 * produce crates, vintage wooden cart, hanging catenary Edison lights & swaying bunting!
 */
function buildFruitMarket(scene: THREE.Scene, maxAniso: number, isSoftwareGl: boolean): BuiltEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const skyTex = makeSkyGradientTexture("#0284C7", "#7DD3FC", "#FEF3C7");
  disposables.push(skyTex);
  scene.background = new THREE.Color(0x38bdf8);
  scene.fog = null;
  const skyDome = createAtmosphericSkyDome({
    zenithColor: 0x0369a1,
    midColor: 0x0ea5e9,
    horizonColor: 0xbae6fd,
    groundColor: 0xd6c09e,
    sunColor: 0xffe8a3,
    sunDir: new THREE.Vector3(7.5, 10.5, -14),
    sunGlowStrength: 0.2,
  });
  group.add(skyDome);

  const hemiLight = new THREE.HemisphereLight(0xfffbeb, 0x8f6b47, 0.78);
  const keyLight = new THREE.DirectionalLight(0xffefc7, 2.75);
  keyLight.position.set(7.5, 10.5, 6.2);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -11;
  keyLight.shadow.camera.right = 11;
  keyLight.shadow.camera.top = 10;
  keyLight.shadow.camera.bottom = -7;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.022;

  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.98);
  rimLight.position.set(-7.5, 6.2, -7.2);

  // Sun-warmed cobblestone bazaar plaza with varied worn stone roughness
  const cobble = createCobbleTextures(maxAniso);
  disposables.push(cobble.map, cobble.bumpMap);
  if (cobble.roughnessMap) disposables.push(cobble.roughnessMap);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 50),
    new THREE.MeshPhysicalMaterial({
      map: cobble.map,
      bumpMap: cobble.bumpMap,
      bumpScale: 0.055,
      roughnessMap: cobble.roughnessMap,
      roughness: 0.82,
      clearcoat: 0.08,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Decorative warm sandstone compass ring inlaid in plaza center
  const plazaRing = new THREE.Mesh(
    new THREE.RingGeometry(2.8, 3.25, 40),
    new THREE.MeshStandardMaterial({ color: 0xe7d3b3, roughness: 0.78 })
  );
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.set(0, 0.008, -0.5);
  plazaRing.receiveShadow = true;
  group.add(plazaRing);

  // Raised stone sidewalk curbs flanking the central plaza
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xcbb79b, roughness: 0.86 });
  const curbL = new THREE.Mesh(new THREE.BoxGeometry(8, 0.18, 22), curbMat);
  curbL.position.set(-8.6, 0.09, -4.5);
  curbL.receiveShadow = true;
  const curbR = curbL.clone();
  curbR.position.x = 8.6;
  group.add(curbL, curbR);

  // Multi-story weathered Mediterranean / Swahili stucco townhouses with balconies & terracotta roofs
  const buildings = [
    { x: -7.4, z: -8.6, w: 5.2, h: 7.4, col: "#F6C28B", shutter: 0x0f766e, seed: 101 },
    { x: -2.2, z: -10.8, w: 4.8, h: 8.6, col: "#FDE68A", shutter: 0xb91c1c, seed: 202 },
    { x: 2.9, z: -10.4, w: 4.9, h: 7.8, col: "#FBCFE8", shutter: 0x1d4ed8, seed: 303 },
    { x: 8.1, z: -8.4, w: 5.2, h: 6.9, col: "#A7F3D0", shutter: 0xc2410c, seed: 404 },
    // Flanking side perspective buildings closing the street naturally
    { x: -10.8, z: -2.2, w: 4.2, h: 6.8, col: "#FED7AA", shutter: 0x0369a1, seed: 505 },
    { x: 10.8, z: -2.0, w: 4.2, h: 6.4, col: "#FEF08A", shutter: 0x15803d, seed: 606 },
  ];

  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.78 });
  const winGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x1e293b, roughness: 0.14, metalness: 0.55, clearcoat: 0.9 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.45, metalness: 0.85 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x5c2d0c, roughness: 0.76 });
  const trimStoneMat = new THREE.MeshStandardMaterial({ color: 0xf5ebd6, roughness: 0.78 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 });
  const bougainvilleaMat = new THREE.MeshStandardMaterial({ color: 0xdb2777, roughness: 0.6 });

  buildings.forEach((b) => {
    const stucco = createStuccoTextures(b.col, maxAniso, b.seed);
    disposables.push(stucco.map, stucco.bumpMap);

    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0, b.z);

    const facade = new THREE.Mesh(
      new THREE.BoxGeometry(b.w, b.h, 3.4),
      new THREE.MeshStandardMaterial({ map: stucco.map, bumpMap: stucco.bumpMap, bumpScale: 0.04, roughness: 0.86 })
    );
    facade.position.y = b.h / 2;
    facade.castShadow = true;
    facade.receiveShadow = true;
    bGroup.add(facade);

    // Molded stone cornice & terracotta pitched eave overhang
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.35, 0.28, 3.72), trimStoneMat);
    cornice.position.y = b.h + 0.04;
    bGroup.add(cornice);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.65, 0.42, 4.1), roofMat);
    roof.position.set(0, b.h + 0.42, 0.1);
    roof.rotation.x = 0.18;
    roof.castShadow = true;
    bGroup.add(roof);

    // Arched carved entrance door on ground floor
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.25, 0.22), trimStoneMat);
    doorFrame.position.set(0, 1.12, 1.72);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.02, 0.16), doorMat);
    door.position.set(0, 1.02, 1.76);
    bGroup.add(doorFrame, door);

    // Upper floor shuttered windows + wrought-iron Juliet balconies with flowers
    const shutterMat = new THREE.MeshStandardMaterial({ color: b.shutter, roughness: 0.72 });
    [-1.15, 1.15].forEach((wx) => {
      const wy = b.h * 0.64;
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.16, 0.34), trimStoneMat);
      sill.position.set(wx, wy - 0.78, 1.78);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.42, 0.14), winGlassMat);
      glass.position.set(wx, wy, 1.72);
      const shL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.42, 0.1), shutterMat);
      shL.position.set(wx - 0.7, wy, 1.76);
      shL.rotation.y = 0.22;
      const shR = shL.clone();
      shR.position.x = wx + 0.7;
      shR.rotation.y = -0.22;
      bGroup.add(sill, glass, shL, shR);

      // Sculpted wrought-iron Juliet balcony railing + lush cascading magenta flowers!
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.055, 0.44), ironMat);
      topRail.position.set(wx, wy - 0.18, 1.94);
      const botPlate = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.075, 0.48), trimStoneMat);
      botPlate.position.set(wx, wy - 0.72, 1.95);
      bGroup.add(topRail, botPlate);
      for (let bi = -3; bi <= 3; bi++) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 6), ironMat);
        bar.position.set(wx + bi * 0.2, wy - 0.45, 2.12);
        bGroup.add(bar);
      }

      for (let f = 0; f < 5; f++) {
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), f % 2 === 0 ? leafMat : bougainvilleaMat);
        bush.position.set(wx - 0.52 + f * 0.26, wy - 0.62 + (f % 2) * 0.11, 2.04);
        bGroup.add(bush);
      }
    });

    group.add(bGroup);
  });

  // Distant warm stone archway connecting center street buildings
  const archTop = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.42, 10, 24, Math.PI), trimStoneMat);
  archTop.position.set(0.3, 4.2, -9.2);
  group.add(archTop);

  // Market Stall Texture Assets
  const awTerra = createStripedAwningTextures("#C2410C", "#FEF3C7", maxAniso);
  const awTeal = createStripedAwningTextures("#0F766E", "#FEF9C3", maxAniso);
  const awSaffron = createStripedAwningTextures("#D97706", "#FFFBEB", maxAniso);
  const awBerry = createStripedAwningTextures("#BE123C", "#FEF2F2", maxAniso);
  const crateTex = createWoodCrateTextures(maxAniso);
  const signLeft = createMarketSignTexture("FRESH FRUITS", "MATUNDA SAFI", "#451A03", "#FDE68A");
  const signRight = createMarketSignTexture("BAZAAR", "SWEET & JUICY", "#134E4A", "#FEF3C7");
  disposables.push(
    awTerra.map,
    awTerra.bumpMap,
    awTeal.map,
    awTeal.bumpMap,
    awSaffron.map,
    awSaffron.bumpMap,
    awBerry.map,
    awBerry.bumpMap,
    crateTex.map,
    crateTex.bumpMap,
    signLeft,
    signRight
  );

  // Four lush bustling market stalls framing our hero stage!
  const stallFL = buildHeroMarketStall(awTerra, crateTex, [0xf59e0b, 0xef4444, 0xfacc15], signLeft, true);
  stallFL.position.set(-4.85, 0, -2.55);
  stallFL.rotation.y = 0.28;

  const stallFR = buildHeroMarketStall(awTeal, crateTex, [0x22c55e, 0xf97316, 0xf43f5e], signRight, false);
  stallFR.position.set(4.85, 0, -2.55);
  stallFR.rotation.y = -0.28;

  const stallBL = buildHeroMarketStall(awSaffron, crateTex, [0xa855f7, 0xef4444, 0x84cc16]);
  stallBL.position.set(-3.4, 0, -6.9);
  stallBL.rotation.y = 0.14;
  stallBL.scale.setScalar(0.86);

  const stallBR = buildHeroMarketStall(awBerry, crateTex, [0xf59e0b, 0x16a34a, 0xf43f5e]);
  stallBR.position.set(3.5, 0, -6.8);
  stallBR.rotation.y = -0.14;
  stallBR.scale.setScalar(0.86);

  group.add(stallFL, stallFR, stallBL, stallBR);

  // Storytelling props: stacked burlap sacks & terracotta potted olive trees
  const sackMat = new THREE.MeshStandardMaterial({ color: 0xb89668, roughness: 0.94 });
  [
    { x: -2.9, z: -1.8, s: 0.42 },
    { x: -2.55, z: -2.15, s: 0.36 },
    { x: 2.85, z: -1.9, s: 0.4 },
  ].forEach((sk) => {
    const sack = new THREE.Mesh(new THREE.SphereGeometry(sk.s, 14, 10), sackMat);
    sack.scale.set(0.88, 1.15, 0.85);
    sack.position.set(sk.x, sk.s * 0.82, sk.z);
    sack.castShadow = true;
    sack.receiveShadow = true;
    group.add(sack);
  });

  // Terracotta amphora planters with leafy citrus trees flanking plaza center
  const terraMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.84 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3415, roughness: 0.9 });
  [-6.8, 6.8].forEach((tx) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.38, 0.85, 18), terraMat);
    pot.position.set(tx, 0.425, -4.6);
    pot.castShadow = true;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.4, 10), trunkMat);
    trunk.position.set(tx, 1.45, -4.6);
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), leafMat);
    crown.position.set(tx, 2.55, -4.6);
    crown.castShadow = true;
    group.add(pot, trunk, crown);
  });

  // Overhead crisscrossing sagging catenary festoon cables + warm glowing Edison bulbs
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.8 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfbbf24, emissiveIntensity: 2.1 });
  const festoonGroup = new THREE.Group();

  const stringConfigs = [
    { z: -1.6, yEnds: 4.55, sag: 0.72, span: 5.6 },
    { z: -4.2, yEnds: 4.85, sag: 0.82, span: 6.4 },
    { z: -6.8, yEnds: 5.15, sag: 0.88, span: 7.2 },
  ];
  const pennantColors = [0xef4444, 0xfbbf24, 0x0ea5e9, 0x22c55e, 0xec4899];

  stringConfigs.forEach((sc, si) => {
    const curvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const x = (u - 0.5) * sc.span * 2;
      const y = sc.yEnds - Math.sin(u * Math.PI) * sc.sag;
      curvePts.push(new THREE.Vector3(x, y, sc.z));
    }
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.025, 6, false), cableMat);
    festoonGroup.add(cable);

    for (let i = 1; i <= 9; i++) {
      const p = curve.getPoint(i / 10);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), bulbMat);
      bulb.position.set(p.x, p.y - 0.14, p.z);
      festoonGroup.add(bulb);

      // Colorful festival triangular bunting flags on midground string
      if (si === 1) {
        const flag = new THREE.Mesh(
          new THREE.ConeGeometry(0.22, 0.38, 3),
          new THREE.MeshStandardMaterial({ color: pennantColors[i % pennantColors.length], roughness: 0.75, side: THREE.DoubleSide })
        );
        flag.rotation.x = Math.PI;
        flag.position.set(p.x + 0.3, p.y - 0.22, p.z);
        festoonGroup.add(flag);
      }
    }
  });
  group.add(festoonGroup);

  const bounceLight = new THREE.PointLight(0xffdfb0, 0.78, 18, 1.45);
  bounceLight.position.set(0, 1.15, 2.6);
  const lanternFillL = new THREE.PointLight(0xfbbf24, 0.75, 10, 1.7);
  lanternFillL.position.set(-4.2, 3.2, -1.6);
  const lanternFillR = new THREE.PointLight(0xfbbf24, 0.75, 10, 1.7);
  lanternFillR.position.set(4.2, 3.2, -1.6);
  scene.add(group, hemiLight, keyLight, rimLight, bounceLight, lanternFillL, lanternFillR);

  return {
    group,
    keyLight,
    rimLight,
    hemiLight,
    update: (t: number) => {
      festoonGroup.rotation.z = Math.sin(t * 0.85) * 0.008;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

function buildPartyDisco(scene: THREE.Scene, _maxAniso: number, isSoftwareGl: boolean): BuiltEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  scene.background = new THREE.Color(0x070517);
  scene.fog = null;

  const hemiLight = new THREE.HemisphereLight(0xc4b5fd, 0x312e81, 0.58);
  const keyLight = new THREE.DirectionalLight(0xfef3c7, 2.18);
  keyLight.position.set(4.5, 8.8, 6.2);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -8;
  keyLight.shadow.camera.right = 8;
  keyLight.shadow.camera.top = 8;
  keyLight.shadow.camera.bottom = -5;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.022;

  const rimLight = new THREE.DirectionalLight(0xf472b6, 1.48);
  rimLight.position.set(-5.5, 5.2, -5.2);

  // Glossy obsidian mirror dance stage
  const baseFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 34),
    new THREE.MeshPhysicalMaterial({ color: 0x09071c, roughness: 0.16, metalness: 0.72, clearcoat: 0.95, clearcoatRoughness: 0.1 })
  );
  baseFloor.rotation.x = -Math.PI / 2;
  baseFloor.receiveShadow = true;
  group.add(baseFloor);

  const tileMats: THREE.MeshStandardMaterial[] = [];
  const palette = [0x4f46e5, 0xc026d3, 0xf59e0b, 0x06b6d4];
  for (let gx = -3; gx <= 3; gx++) {
    for (let gz = -2; gz <= 2; gz++) {
      const mat = new THREE.MeshStandardMaterial({
        color: palette[Math.abs(gx + gz) % palette.length],
        emissive: palette[Math.abs(gx + gz) % palette.length],
        emissiveIntensity: 0.35,
        roughness: 0.22,
        metalness: 0.45,
      });
      tileMats.push(mat);
      const tile = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.04, 1.16), mat);
      tile.position.set(gx * 1.26, 0.005, gz * 1.26 - 0.5);
      tile.receiveShadow = true;
      group.add(tile);
    }
  }

  // Overhead aluminum concert truss arch + moving-head spotlight cans
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.28 });
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.28, 0.28), trussMat);
  topBar.position.set(0, 5.65, -2.1);
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.8, 0.28), trussMat);
  legL.position.set(-5.5, 2.9, -2.1);
  const legR = legL.clone();
  legR.position.x = 5.5;
  group.add(topBar, legL, legR);

  // Glowing neon arch ring framing center stage
  const neonRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.09, 12, 48, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  neonRing.position.set(0, 1.2, -5.6);
  group.add(neonRing);

  // Dual towering stereo speaker stacks with pulsing woofer cones!
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.65, metalness: 0.2 });
  const coneMat = new THREE.MeshPhysicalMaterial({ color: 0x3f3f46, roughness: 0.3, metalness: 0.5 });
  const woofers: THREE.Mesh[] = [];
  [-5.2, 5.2].forEach((sx) => {
    const stack = new THREE.Mesh(new THREE.BoxGeometry(1.55, 3.8, 1.3), cabinetMat);
    stack.position.set(sx, 1.9, -4.4);
    stack.castShadow = true;
    group.add(stack);
    [1.05, 2.55].forEach((wy) => {
      const woofer = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.34, 0.16, 22), coneMat);
      woofer.rotation.x = Math.PI / 2;
      woofer.position.set(sx, wy, -3.72);
      woofers.push(woofer);
      group.add(woofer);
    });
  });

  // Spinning chrome mirror disco ball
  const discoBall = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.82, 2),
    new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, metalness: 0.98, roughness: 0.08, flatShading: true })
  );
  discoBall.position.set(0, 4.75, -1.65);
  group.add(discoBall);

  // Subtle rear stage accent beams kept strictly behind performers (zero haze across actors)
  const beams: THREE.Mesh[] = [];
  [
    { x: -3.4, col: 0xfbbf24 },
    { x: 0, col: 0x38bdf8 },
    { x: 3.4, col: 0xf472b6 },
  ].forEach((b) => {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.42, 12), cabinetMat);
    can.position.set(b.x, 5.42, -3.6);
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(1.6, 8.4, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: b.col,
        transparent: true,
        opacity: 0.065,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    beam.position.set(b.x, 3.6, -3.8);
    beams.push(beam);
    group.add(can, beam);
  });

  // Backstage glowing equalizer bars
  const eqBars: THREE.Mesh[] = [];
  for (let i = -5; i <= 5; i++) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 1.0, 0.24),
      new THREE.MeshStandardMaterial({
        color: palette[Math.abs(i) % palette.length],
        emissive: palette[Math.abs(i) % palette.length],
        emissiveIntensity: 1.05,
        roughness: 0.28,
      })
    );
    bar.position.set(i * 0.72, 0.5, -5.2);
    eqBars.push(bar);
    group.add(bar);
  }

  scene.add(group, hemiLight, keyLight, rimLight);

  return {
    group,
    keyLight,
    rimLight,
    hemiLight,
    update: (t: number) => {
      discoBall.rotation.y = t * 0.65;
      beams.forEach((b, idx) => {
        b.rotation.z = Math.sin(t * (0.9 + idx * 0.25) + idx * 2.1) * 0.44;
        b.rotation.x = Math.cos(t * 0.7 + idx) * 0.18;
      });
      eqBars.forEach((bar, idx) => {
        const s = 0.6 + Math.abs(Math.sin(t * 3.8 + idx * 0.75)) * 3.6;
        bar.scale.y = s;
        bar.position.y = s * 0.5;
      });
      const pulse = 1 + Math.abs(Math.sin(t * 6.4)) * 0.08;
      woofers.forEach((w) => w.scale.set(pulse, 1, pulse));
      tileMats.forEach((m, idx) => {
        m.emissiveIntensity = 0.22 + (Math.sin(t * 2.8 + idx * 0.55) * 0.5 + 0.5) * 0.62;
      });
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

function makeCafeMenuTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#1E2226";
  ctx.fillRect(0, 0, 512, 640);
  ctx.strokeStyle = "#C9A25E";
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, 472, 600);
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, 440, 568);

  ctx.fillStyle = "#F5E6C8";
  ctx.font = "bold 46px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("CORNER CAFÉ", 256, 108);

  ctx.fillStyle = "#C9A25E";
  ctx.fillRect(110, 128, 292, 3);

  const items = [
    ["ESPRESSO", "$3.50"],
    ["CAPPUCCINO", "$4.50"],
    ["MANGO LASSI", "$5.00"],
    ["FRESH JUICE", "$4.75"],
    ["CROISSANT", "$3.80"],
    ["FRUIT TART", "$5.25"],
  ];
  ctx.textAlign = "left";
  ctx.font = "600 28px system-ui, sans-serif";
  items.forEach(([name, price], i) => {
    const y = 205 + i * 62;
    ctx.fillStyle = "#E7E5E4";
    ctx.fillText(name, 70, y);
    ctx.fillStyle = "#F5E6C8";
    ctx.textAlign = "right";
    ctx.fillText(price, 442, y);
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(70, y + 16, 372, 2);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildModernCafe(scene: THREE.Scene, maxAniso: number, isSoftwareGl: boolean): BuiltEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  scene.background = new THREE.Color(0x88bae8);
  scene.fog = null;

  // Sculpted warm daylight key + cool sky bounce + gentle front-left window fill
  const hemiLight = new THREE.HemisphereLight(0xfffbf2, 0x6f4e37, 0.82);
  const keyLight = new THREE.DirectionalLight(0xffefd0, 2.65);
  keyLight.position.set(4.8, 7.6, 6.2);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -7.5;
  keyLight.shadow.camera.right = 7.5;
  keyLight.shadow.camera.top = 7.5;
  keyLight.shadow.camera.bottom = -3.5;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 24;
  keyLight.shadow.bias = -0.0003;
  keyLight.shadow.normalBias = 0.02;

  const rimLight = new THREE.DirectionalLight(0xbae0ff, 1.05);
  rimLight.position.set(-4.8, 5.2, -4.6);

  const shadowTex = createSoftShadowTexture();
  disposables.push(shadowTex);
  const addAoDisc = (x: number, z: number, sx: number, sz: number, opacity = 0.56) => {
    const disc = new THREE.Mesh(
      new THREE.PlaneGeometry(sx, sz),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, 0.008, z);
    group.add(disc);
  };

  // Staggered European walnut plank floor (eliminates boring horizontal bar striping!)
  const floorTex = createCafeFloorTextures(maxAniso);
  floorTex.map.repeat.set(3.2, 2.6);
  floorTex.bumpMap.repeat.set(3.2, 2.6);
  if (floorTex.roughnessMap) floorTex.roughnessMap.repeat.set(3.2, 2.6);
  disposables.push(floorTex.map, floorTex.bumpMap);
  if (floorTex.roughnessMap) disposables.push(floorTex.roughnessMap);

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex.map,
    bumpMap: floorTex.bumpMap,
    bumpScale: 0.022,
    roughnessMap: floorTex.roughnessMap,
    roughness: 0.58,
    metalness: 0.04,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 20), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Subtle woven oatmeal-taupe floor runner anchoring the center stage softly
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 2.5),
    new THREE.MeshStandardMaterial({ color: 0xb9aa96, roughness: 0.96, metalness: 0 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.004, -0.5);
  rug.receiveShadow = true;
  group.add(rug);
  const rugBorder = new THREE.Mesh(
    new THREE.PlaneGeometry(4.0, 2.7),
    new THREE.MeshStandardMaterial({ color: 0x735b46, roughness: 0.95 })
  );
  rugBorder.rotation.x = -Math.PI / 2;
  rugBorder.position.set(0, 0.003, -0.5);
  group.add(rugBorder);

  // Warm cream plaster walls + deep espresso walnut wainscoting + brushed brass molding
  const plasterTex = createStuccoTextures("#EFE8DC", maxAniso, 419);
  plasterTex.map.repeat.set(3.2, 1.8);
  plasterTex.bumpMap.repeat.set(3.2, 1.8);
  disposables.push(plasterTex.map, plasterTex.bumpMap);
  const plasterMat = new THREE.MeshStandardMaterial({
    map: plasterTex.map,
    bumpMap: plasterTex.bumpMap,
    bumpScale: 0.014,
    roughness: 0.9,
  });
  const wainscotMat = new THREE.MeshStandardMaterial({ color: 0x3b261a, roughness: 0.54, metalness: 0.04 });
  const woodShelfMat = new THREE.MeshStandardMaterial({ color: 0x6b442a, roughness: 0.56 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a050, roughness: 0.28, metalness: 0.85 });
  const mullionMat = new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.36, metalness: 0.68 });
  const marbleMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f2ec,
    roughness: 0.2,
    metalness: 0.02,
    clearcoat: 0.48,
  });

  // CLOSED ceiling slab + warm walnut crown cornice (eliminates blue sky leak above wall!)
  const ceiling = new THREE.Mesh(
    new THREE.BoxGeometry(22, 0.35, 18),
    new THREE.MeshStandardMaterial({ color: 0xe9e1d4, roughness: 0.92 })
  );
  ceiling.position.set(0, 6.25, -1.0);
  group.add(ceiling);
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(19, 0.24, 0.28), wainscotMat);
  cornice.position.set(0, 5.96, -4.96);
  group.add(cornice);

  // Back wall split with window positioned centered-left (`x: -1.7..1.05`) so 9:16 sees BOTH window AND café wall/counter/menu!
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(6.8, 6.6, 0.3), plasterMat);
  leftWall.position.set(-5.1, 3.2, -5.05);
  leftWall.receiveShadow = true;
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(7.8, 6.6, 0.3), plasterMat);
  rightWall.position.set(4.95, 3.2, -5.05);
  rightWall.receiveShadow = true;
  const topHeader = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.5, 0.3), plasterMat);
  topHeader.position.set(-0.32, 5.72, -5.05);
  const lowerSill = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.18, 0.3), wainscotMat);
  lowerSill.position.set(-0.32, 0.59, -5.05);
  group.add(leftWall, rightWall, topHeader, lowerSill);

  const sideGeo = new THREE.BoxGeometry(0.3, 6.6, 15.0);
  const sideL = new THREE.Mesh(sideGeo, plasterMat);
  sideL.position.set(-8.2, 3.2, 1.8);
  const sideR = new THREE.Mesh(sideGeo, plasterMat);
  sideR.position.set(8.2, 3.2, 1.8);
  group.add(sideL, sideR);

  // Wainscoting panels + baseboard + brass chair rail
  const wsBackL = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.18, 0.34), wainscotMat);
  wsBackL.position.set(-5.1, 0.59, -5.02);
  const wsBackR = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.18, 0.34), wainscotMat);
  wsBackR.position.set(4.95, 0.59, -5.02);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.055, 0.38), brassMat);
  rail.position.set(0, 1.2, -5.0);
  const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.14, 0.38), wainscotMat);
  baseTrim.position.set(0, 0.07, -4.98);
  group.add(wsBackL, wsBackR, rail, baseTrim);

  // Exterior sunlit street/courtyard visible through the tall French window
  const extSky = createAtmosphericSkyDome({
    zenithColor: "#4A88D9",
    midColor: "#8CC1F8",
    horizonColor: "#EBF4FC",
    groundColor: "#78A064",
    sunColor: "#FFF6D8",
    sunDir: new THREE.Vector3(0.45, 0.6, -0.64),
    sunGlowStrength: 0.14,
  });
  group.add(extSky);

  const extPatio = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 14),
    new THREE.MeshStandardMaterial({ color: 0xc2b7a1, roughness: 0.88 })
  );
  extPatio.rotation.x = -Math.PI / 2;
  extPatio.position.set(0, 0.02, -11.5);
  group.add(extPatio);

  // Subtle sunlit warm limestone town building across the courtyard (real depth, zero fake green balls!)
  const extBuilding = new THREE.Mesh(
    new THREE.BoxGeometry(9.0, 5.2, 2.0),
    new THREE.MeshStandardMaterial({ color: 0xded3c1, roughness: 0.86 })
  );
  extBuilding.position.set(-0.5, 2.6, -13.2);
  group.add(extBuilding);
  [-2.2, -0.4, 1.4].forEach((wx) => {
    const ew = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.35, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x56708a, roughness: 0.32, metalness: 0.2 })
    );
    ew.position.set(wx, 3.0, -12.16);
    group.add(ew);
  });

  // Multi-cluster organic botanical patio trees (NOT smooth green hemisphere blobs!)
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x593a24, roughness: 0.92 });
  const leafDark = new THREE.MeshStandardMaterial({ color: 0x245530, roughness: 0.78 });
  const leafMid = new THREE.MeshStandardMaterial({ color: 0x327340, roughness: 0.74 });
  const leafLight = new THREE.MeshStandardMaterial({ color: 0x4b9352, roughness: 0.7 });
  const buildExteriorTree = (tx: number, tz: number, sc: number) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * sc, 0.13 * sc, 1.8 * sc, 8), barkMat);
    trunk.position.set(tx, 0.9 * sc, tz);
    group.add(trunk);
    const puffs = [
      [0, 2.15, 0, 0.62, leafDark],
      [-0.42, 1.92, 0.18, 0.44, leafMid],
      [0.44, 1.98, -0.1, 0.46, leafLight],
      [-0.18, 2.48, -0.15, 0.42, leafLight],
      [0.24, 2.38, 0.22, 0.38, leafMid],
    ] as const;
    puffs.forEach(([px, py, pz, pr, pm]) => {
      const c = new THREE.Mesh(new THREE.DodecahedronGeometry(pr * sc, 1), pm);
      c.position.set(tx + px * sc, py * sc, tz + pz * sc);
      group.add(c);
    });
  };
  buildExteriorTree(-1.85, -8.2, 0.96);
  buildExteriorTree(0.95, -9.0, 1.12);

  // Exterior low black wrought-iron terrace rail visible outside lower window
  const railBar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.05, 0.05), mullionMat);
  railBar.position.set(-0.32, 1.56, -5.65);
  group.add(railBar);
  for (let p = -1.6; p <= 1.1; p += 0.38) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.55, 0.035), mullionMat);
    post.position.set(p, 1.32, -5.65);
    group.add(post);
  }

  // Slender black anodized steel French window frame & crisp mullions
  const winFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.85, 0.36), mullionMat);
  winFrameL.position.set(-1.76, 3.08, -5.02);
  const winFrameR = winFrameL.clone();
  winFrameR.position.x = 1.12;
  const winTop = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.11, 0.36), mullionMat);
  winTop.position.set(-0.32, 4.98, -5.02);
  const winMidV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.82, 0.22), mullionMat);
  winMidV.position.set(-0.32, 3.08, -5.02);
  const winCross = new THREE.Mesh(new THREE.BoxGeometry(2.88, 0.06, 0.22), mullionMat);
  winCross.position.set(-0.32, 3.3, -5.02);
  const winCrossLow = new THREE.Mesh(new THREE.BoxGeometry(2.88, 0.05, 0.22), mullionMat);
  winCrossLow.position.set(-0.32, 2.02, -5.02);
  group.add(winFrameL, winFrameR, winTop, winMidV, winCross, winCrossLow);

  // FRAMED "CORNER CAFÉ" CHALKBOARD MENU — placed RIGHT INSIDE 9:16 vertical right-back wall!
  const menuTex = makeCafeMenuTexture();
  disposables.push(menuTex);
  const menuFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.78, 0.05), brassMat);
  menuFrame.position.set(2.12, 3.72, -4.87);
  const menuBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.66, 0.06),
    new THREE.MeshStandardMaterial({ map: menuTex, roughness: 0.82 })
  );
  menuBoard.position.set(2.12, 3.72, -4.84);
  group.add(menuFrame, menuBoard);

  // Floating timber coffee shelves with jars & ceramic cups under chalkboard menu (adds rich vertical detail!)
  [2.38, 1.88].forEach((sy) => {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.055, 0.34), woodShelfMat);
    shelf.position.set(2.12, sy, -4.74);
    group.add(shelf);
  });
  const jarColors = [0xd97706, 0x7c2d12, 0x15803d, 0xfef3c7];
  [1.56, 1.94, 2.32, 2.66].forEach((jx, idx) => {
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.24 + (idx % 2) * 0.06, 14),
      new THREE.MeshStandardMaterial({ color: jarColors[idx], roughness: 0.42 })
    );
    jar.position.set(jx, 2.53, -4.72);
    group.add(jar);
  });
  [1.72, 2.08, 2.46].forEach((cx) => {
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.056, 0.12, 14),
      new THREE.MeshStandardMaterial({ color: 0xfaf7f2, roughness: 0.24 })
    );
    mug.position.set(cx, 1.97, -4.72);
    group.add(mug);
  });

  // ESPRESSO BAR COUNTER angled slightly into right-rear midground — clearly VISIBLE in 9:16 vertical shots!
  const counterBase = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.04, 1.05), wainscotMat);
  counterBase.position.set(2.1, 0.52, -3.55);
  counterBase.castShadow = true;
  counterBase.receiveShadow = true;
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.08, 1.18), marbleMat);
  counterTop.position.set(2.1, 1.08, -3.55);
  counterTop.receiveShadow = true;
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.9, roughness: 0.2 });
  const espressoBody = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.5, 0.48), chromeMat);
  espressoBody.position.set(1.62, 1.37, -3.56);
  espressoBody.castShadow = true;
  const espressoTrim = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 0.5), mullionMat);
  espressoTrim.position.set(1.62, 1.22, -3.55);
  const pastryPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.05, 18), marbleMat);
  pastryPlate.position.set(2.55, 1.14, -3.48);
  const croissant = new THREE.Mesh(
    new THREE.TorusGeometry(0.1, 0.048, 8, 14, Math.PI * 1.3),
    new THREE.MeshStandardMaterial({ color: 0xc97b30, roughness: 0.68 })
  );
  croissant.rotation.x = Math.PI / 2;
  croissant.position.set(2.55, 1.2, -3.48);
  group.add(counterBase, counterTop, espressoBody, espressoTrim, pastryPlate, croissant);
  addAoDisc(2.1, -3.55, 3.0, 1.45, 0.52);

  // LEFT-BACK MARBLE BISTRO TABLE, ESPRESSO CUP & BENTWOOD CHAIR — right inside 9:16 vertical framing!
  const addBistroSet = (tx: number, tz: number) => {
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.056, 0.92, 12), brassMat);
    pedestal.position.set(tx, 0.46, tz);
    pedestal.castShadow = true;
    const baseFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.05, 16), mullionMat);
    baseFoot.position.set(tx, 0.025, tz);
    const tabletop = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.52, 0.058, 24), marbleMat);
    tabletop.position.set(tx, 0.94, tz);
    tabletop.castShadow = true;
    tabletop.receiveShadow = true;
    const saucer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.075, 0.02, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 })
    );
    saucer.position.set(tx + 0.14, 0.98, tz - 0.06);
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.046, 0.088, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18 })
    );
    cup.position.set(tx + 0.14, 1.03, tz - 0.06);
    // Tiny vase with sunlit stem accent
    const vase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.052, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: 0xb45334, roughness: 0.62 })
    );
    vase.position.set(tx - 0.12, 1.05, tz + 0.06);
    const sprig = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), leafMid);
    sprig.position.set(tx - 0.12, 1.18, tz + 0.06);
    group.add(pedestal, baseFoot, tabletop, saucer, cup, vase, sprig);
    addAoDisc(tx, tz, 1.25, 1.25, 0.58);

    // Pair of slender café chairs tucked tightly beside table (connected backrests!)
    [-0.72, 0.72].forEach((offX) => {
      const sign = Math.sign(offX);
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.23, 0.055, 16), wainscotMat);
      seat.position.set(tx + offX, 0.54, tz);
      seat.castShadow = true;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, 0.54, 10), mullionMat);
      leg.position.set(tx + offX, 0.27, tz);
      const back = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.026, 8, 18, Math.PI), wainscotMat);
      back.position.set(tx + offX + sign * 0.2, 0.82, tz);
      back.rotation.y = Math.PI / 2;
      // Vertical support posts connecting bentwood backrest arch solidly down into seat
      [-0.205, 0.205].forEach((pz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.30, 8), wainscotMat);
        post.position.set(tx + offX + sign * 0.2, 0.69, tz + pz);
        group.add(post);
      });
      group.add(seat, leg, back);
      addAoDisc(tx + offX, tz, 0.65, 0.65, 0.42);
    });
  };
  addBistroSet(-1.68, -2.55);

  // Subtle decorative framed botanical print on far-left back wall
  const artC = document.createElement("canvas");
  artC.width = 256;
  artC.height = 320;
  const actx = artC.getContext("2d")!;
  actx.fillStyle = "#F4EFE6";
  actx.fillRect(0, 0, 256, 320);
  actx.fillStyle = "#3E624A";
  actx.beginPath();
  actx.ellipse(128, 148, 66, 98, -0.18, 0, Math.PI * 2);
  actx.fill();
  actx.strokeStyle = "#F4EFE6";
  actx.lineWidth = 4;
  actx.beginPath();
  actx.moveTo(114, 240);
  actx.quadraticCurveTo(126, 150, 142, 62);
  actx.stroke();
  for (let i = 0; i < 4; i++) {
    const yy = 105 + i * 32;
    actx.beginPath();
    actx.moveTo(126 + (2 - i) * 3, yy);
    actx.lineTo(175, yy - 18);
    actx.moveTo(126 + (2 - i) * 3, yy);
    actx.lineTo(80, yy - 14);
    actx.stroke();
  }
  actx.strokeStyle = "#5B4636";
  actx.lineWidth = 4;
  actx.beginPath();
  actx.moveTo(114, 232);
  actx.lineTo(108, 286);
  actx.stroke();
  const artTex = new THREE.CanvasTexture(artC);
  artTex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(artTex);
  const artFrame = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.32, 0.045), brassMat);
  artFrame.position.set(-2.68, 3.35, -4.88);
  const artCanvas = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 1.18, 0.05),
    new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.78 })
  );
  artCanvas.position.set(-2.68, 3.35, -4.85);
  group.add(artFrame, artCanvas);

  // Warm brass & frosted-glass pendant globes hanging from the closed ceiling
  const globeMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e7,
    emissive: 0xffd28a,
    emissiveIntensity: 0.52,
    roughness: 0.25,
  });
  [-1.55, 0.0, 1.8].forEach((px, idx) => {
    const rodLen = idx === 1 ? 1.55 : 1.78;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, rodLen, 8), brassMat);
    rod.position.set(px, 6.08 - rodLen / 2, -2.95);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 14), globeMat);
    globe.position.set(px, 6.08 - rodLen, -2.95);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.11, 12), brassMat);
    cap.position.set(px, 6.2 - rodLen, -2.95);
    group.add(rod, globe, cap);
  });

  // Layered potted indoor ficus trees framing window/left-edge inside vertical view
  const potMat = new THREE.MeshStandardMaterial({ color: 0xa64e32, roughness: 0.82 });
  [
    { x: -2.25, z: -4.15 },
    { x: 0.85, z: -4.25 },
  ].forEach((pt) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.56, 16), potMat);
    pot.position.set(pt.x, 0.28, pt.z);
    pot.castShadow = true;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.052, 0.92, 8), barkMat);
    stem.position.set(pt.x, 0.94, pt.z);
    group.add(pot, stem);
    addAoDisc(pt.x, pt.z, 0.95, 0.95, 0.52);
    const clusters = [
      [0, 1.55, 0, 0.34, leafDark],
      [-0.22, 1.38, 0.12, 0.26, leafMid],
      [0.24, 1.44, -0.08, 0.26, leafLight],
      [0.05, 1.82, 0.1, 0.24, leafLight],
    ] as const;
    clusters.forEach(([cx, cy, cz, cr, cm]) => {
      const leafBall = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 1), cm);
      leafBall.position.set(pt.x + cx, cy, pt.z + cz);
      leafBall.castShadow = true;
      group.add(leafBall);
    });
  });

  scene.add(group, hemiLight, keyLight, rimLight);

  return {
    group,
    keyLight,
    rimLight,
    hemiLight,
    update: () => {
      // Crisp sunlit architectural café — steady shadows, zero fake fog or haze
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

function buildCityPlaza(scene: THREE.Scene, maxAniso: number, isSoftwareGl: boolean): BuiltEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  scene.background = new THREE.Color(0x6eb5f0);
  scene.fog = null;

  const skyDome = createAtmosphericSkyDome({
    zenithColor: "#1D4ED8",
    midColor: "#3B82F6",
    horizonColor: "#CFE8FC",
    groundColor: "#8FA3B5",
    sunColor: "#FFF6D8",
    sunDir: new THREE.Vector3(0.46, 0.64, 0.58),
    sunGlowStrength: 0.22,
  });
  group.add(skyDome);

  const hemiLight = new THREE.HemisphereLight(0xdceeff, 0x736b63, 0.78);
  const keyLight = new THREE.DirectionalLight(0xfff5dc, 2.75);
  keyLight.position.set(6.8, 10.5, 7.6);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -9.5;
  keyLight.shadow.camera.right = 9.5;
  keyLight.shadow.camera.top = 8.5;
  keyLight.shadow.camera.bottom = -4.5;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 30;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.025;

  const rimLight = new THREE.DirectionalLight(0xbde0ff, 0.88);
  rimLight.position.set(-6.0, 6.2, -5.8);

  // Clean sunlit granite-cobble pedestrian plaza floor
  const cobbleTex = createCobbleTextures(maxAniso);
  cobbleTex.map.repeat.set(5, 4);
  cobbleTex.bumpMap.repeat.set(5, 4);
  disposables.push(cobbleTex.map, cobbleTex.bumpMap);
  const plazaMat = new THREE.MeshStandardMaterial({
    map: cobbleTex.map,
    bumpMap: cobbleTex.bumpMap,
    bumpScale: 0.028,
    color: 0xd8d5ce,
    roughness: 0.74,
    metalness: 0.03,
  });
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(34, 24), plazaMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.receiveShadow = true;
  group.add(plaza);

  // Curb + asphalt boulevard & crisp zebra crosswalk stripes behind stage
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 6.2),
    new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.86 })
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.set(0, 0.012, -8.4);
  asphalt.receiveShadow = true;
  group.add(asphalt);

  const curb = new THREE.Mesh(
    new THREE.BoxGeometry(36, 0.14, 0.34),
    new THREE.MeshStandardMaterial({ color: 0xbcb8af, roughness: 0.82 })
  );
  curb.position.set(0, 0.07, -5.3);
  curb.receiveShadow = true;
  group.add(curb);

  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.7 });
  for (let s = -4; s <= 4; s += 2) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.015, 3.8), stripeMat);
    stripe.position.set(s * 0.9, 0.02, -8.4);
    group.add(stripe);
  }

  // Modern architectural storefronts along the boulevard with crisp anodized mullions
  const stoneLightTex = createStuccoTextures("#E6E0D6", maxAniso, 601);
  stoneLightTex.map.repeat.set(2, 2);
  stoneLightTex.bumpMap.repeat.set(2, 2);
  disposables.push(stoneLightTex.map, stoneLightTex.bumpMap);
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneLightTex.map,
    bumpMap: stoneLightTex.bumpMap,
    bumpScale: 0.018,
    roughness: 0.82,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7cb0d6,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
  });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.34, metalness: 0.78 });
  const awningTex = createStripedAwningTextures("#1F4E5F", "#F5F2EB", maxAniso);
  disposables.push(awningTex.map, awningTex.bumpMap);
  const awningMat = new THREE.MeshStandardMaterial({
    map: awningTex.map,
    bumpMap: awningTex.bumpMap,
    bumpScale: 0.015,
    roughness: 0.76,
  });

  const addStorefront = (bx: number, bz: number, bw: number, bh: number, accentHex: number) => {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(bw, bh, 3.4),
      accentHex === 0xe6e0d6 ? stoneMat : new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.76 })
    );
    body.position.set(bx, bh / 2, bz);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.78, 2.5, 0.08), glassMat);
    glass.position.set(bx, 1.45, bz + 1.72);
    group.add(glass);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.84, 0.14, 1.15), awningMat);
    awning.position.set(bx, 2.86, bz + 2.15);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    group.add(awning);

    // Clean upper-floor windows
    const rows = Math.max(1, Math.floor((bh - 3.6) / 1.9));
    for (let r = 0; r < rows; r++) {
      const wy = 4.35 + r * 1.85;
      [-bw * 0.25, bw * 0.25].forEach((wx) => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.28, 1.25, 0.08), glassMat);
        w.position.set(bx + wx, wy, bz + 1.72);
        group.add(w);
      });
    }
  };
  addStorefront(-7.2, -13.4, 5.4, 7.8, 0xe6e0d6);
  addStorefront(-1.2, -13.8, 5.8, 9.6, 0xcfd6dc);
  addStorefront(5.4, -13.4, 6.2, 8.2, 0xe5d7c4);

  // Distant crisp skyline towers behind boulevard for urban horizon depth (zero fog wash!)
  const towerMat = new THREE.MeshPhysicalMaterial({ color: 0x5c7c99, roughness: 0.22, metalness: 0.48, clearcoat: 0.5 });
  const towerSpecs = [
    { x: -12.5, z: -22, w: 4.4, h: 15 },
    { x: -6.2, z: -25, w: 5.0, h: 20 },
    { x: 0.8, z: -26, w: 4.8, h: 23 },
    { x: 7.5, z: -24, w: 5.2, h: 18 },
    { x: 13.5, z: -22, w: 4.6, h: 14 },
  ];
  towerSpecs.forEach((tw) => {
    const t = new THREE.Mesh(new THREE.BoxGeometry(tw.w, tw.h, 4.2), towerMat);
    t.position.set(tw.x, tw.h / 2, tw.z);
    group.add(t);
  });

  // Architectural slatted timber park bench & raised stone tree planters off center lane
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.66 });
  const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.1, 0.58), timberMat);
  benchSeat.position.set(-4.3, 0.52, -3.55);
  benchSeat.castShadow = true;
  const benchBack = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.46, 0.08), timberMat);
  benchBack.position.set(-4.3, 0.88, -3.82);
  benchBack.rotation.x = -0.14;
  [-5.1, -3.5].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.52, 0.52), steelMat);
    leg.position.set(lx, 0.26, -3.55);
    leg.castShadow = true;
    group.add(leg);
  });
  group.add(benchSeat, benchBack);

  // Clean street lamps flanking the promenade
  [-5.6, 5.2].forEach((lx) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.5, 10), steelMat);
    pole.position.set(lx, 2.25, -4.65);
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.07, 0.07), steelMat);
    arm.position.set(lx + (lx < 0 ? 0.36 : -0.36), 4.46, -4.65);
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.12, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0cc, emissiveIntensity: 0.35 })
    );
    lamp.position.set(lx + (lx < 0 ? 0.68 : -0.68), 4.4, -4.65);
    group.add(pole, arm, lamp);
  });

  // Raised limestone planters with layered street trees
  const canopyMatA = new THREE.MeshStandardMaterial({ color: 0x2f7a44, roughness: 0.68 });
  const canopyMatB = new THREE.MeshStandardMaterial({ color: 0x3b8f50, roughness: 0.65 });
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.9 });
  [
    { x: 4.55, z: -3.55 },
    { x: -6.8, z: -4.2 },
  ].forEach((pt, idx) => {
    const planter = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.56, 1.55), stoneMat);
    planter.position.set(pt.x, 0.28, pt.z);
    planter.castShadow = true;
    planter.receiveShadow = true;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 2.1, 10), barkMat);
    trunk.position.set(pt.x, 1.52, pt.z);
    trunk.castShadow = true;
    const c1 = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), canopyMatA);
    c1.position.set(pt.x, 3.0, pt.z);
    c1.castShadow = true;
    const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 10), canopyMatB);
    c2.position.set(pt.x + (idx === 0 ? -0.45 : 0.45), 3.25, pt.z + 0.25);
    group.add(planter, trunk, c1, c2);
  });

  scene.add(group, hemiLight, keyLight, rimLight);

  return {
    group,
    keyLight,
    rimLight,
    hemiLight,
    update: () => {
      // Crisp bright urban daylight — steady shadows, zero fake fog/haze
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function buildCartoonEnvironment(
  scene: THREE.Scene,
  styleId: CartoonStyleId,
  maxAniso: number,
  isSoftwareGl: boolean
): BuiltEnvironment {
  if (styleId === "tropical_beach") return buildTropicalBeach(scene, maxAniso, isSoftwareGl);
  if (styleId === "fruit_market") return buildFruitMarket(scene, maxAniso, isSoftwareGl);
  if (styleId === "modern_cafe") return buildModernCafe(scene, maxAniso, isSoftwareGl);
  if (styleId === "city_plaza") return buildCityPlaza(scene, maxAniso, isSoftwareGl);
  if (styleId === "party_disco") return buildPartyDisco(scene, maxAniso, isSoftwareGl);
  return buildSunnyKitchen(scene, maxAniso, isSoftwareGl);
}
