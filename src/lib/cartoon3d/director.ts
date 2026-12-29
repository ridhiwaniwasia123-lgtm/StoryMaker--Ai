import * as THREE from "three";
import {
  CartoonAction,
  CartoonCameraMode,
  CartoonEmotion,
  CartoonProject,
  CartoonStyleId,
  FRUIT_MAP,
  FruitId,
  ReactionAction,
} from "../../types/cartoon";
import { CartoonTimelineSegment } from "../cartoonEngine";
import { FruitRig } from "./fruitCharacters";

interface PoseState {
  x: number;
  z: number;
  rootY: number;
  rootYaw: number;
  pelvisY: number;
  pelvisRotX: number;
  pelvisRotZ: number;
  torsoRotX: number;
  torsoRotY: number;
  torsoRotZ: number;
  torsoScaleX: number;
  torsoScaleY: number;
  headRotX: number;
  headRotY: number;
  headRotZ: number;
  armLX: number;
  armLZ: number;
  elbowLX: number;
  forearmTwistL: number;
  wristLX: number;
  fingerCurlL: number;
  armRX: number;
  armRZ: number;
  elbowRX: number;
  forearmTwistR: number;
  wristRX: number;
  fingerCurlR: number;
  legLX: number;
  kneeLX: number;
  ankleLX: number;
  legRX: number;
  kneeRX: number;
  ankleRX: number;
  browLiftL: number;
  browTiltL: number;
  browLiftR: number;
  browTiltR: number;
  eyeOpen: number; // 0 closed, 1 open, 1.12 alert
  happySquint: number; // 0..1
  gazeYaw: number;
  gazePitch: number;
  smile: number; // -0.35..1.0
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Balanced cinematic stage blocking marks forming a natural conversation arc.
 * Wider spacing keeps tailored silhouettes clean and readable without crowding.
 */
function getBaseStageSlot(index: number, count: number): { x: number; z: number } {
  if (count <= 1) return { x: 0, z: 0 };
  const spacing = count === 2 ? 2.25 : count === 3 ? 1.95 : 1.65;
  const x = (index - (count - 1) / 2) * spacing;
  const z = -Math.abs(index - (count - 1) / 2) * 0.42;
  return { x, z };
}

/**
 * Checks whether the story script actually calls for dancing, jumping, or celebrating
 * so characters never jump, bounce, or dance randomly during ordinary dialogue.
 */
function storyCallsForDance(text: string, heading: string, styleId?: CartoonStyleId): boolean {
  if (styleId === "party_disco") return true;
  const combined = `${heading} ${text}`.toLowerCase();
  return /\b(dance|dancing|boogie|party|groove|music|song|disco|cheza|ngoma|sherehe|muziki|wimbo)\b/.test(combined);
}

function storyCallsForJump(text: string, heading: string): boolean {
  const combined = `${heading} ${text}`.toLowerCase();
  return /\b(jump|leap|hop|hurrah|hooray|celebrate|won|victory|cheer|ruka|shangwe|shinda|hongera|furaha kubwa)\b/.test(combined);
}

/**
 * Resolves the purposeful, story-motivated action for each character in a segment.
 */
export function getSegmentActionForCast(
  segment: CartoonTimelineSegment,
  fruitId: FruitId,
  index: number,
  styleId?: CartoonStyleId
): { action: CartoonAction | ReactionAction; emotion: CartoonEmotion; isSpeaking: boolean } {
  if (segment.type === "title" || !segment.line) {
    // Calm, poised theatrical opening tableau: confident standing, gentle welcome on lead
    return {
      action: index === 0 ? "wave" : "idle",
      emotion: "happy",
      isSpeaking: false,
    };
  }

  const line = segment.line;
  const text = line.text || "";
  const heading = segment.scene?.heading || "";
  const isSpeaking = line.speakerId === fruitId;

  if (isSpeaking) {
    let act: CartoonAction = line.action;
    if (act === "dance" && !storyCallsForDance(text, heading, styleId)) {
      act = "talk";
    } else if ((act === "jump" || act === "celebrate") && !storyCallsForJump(text, heading)) {
      act = "talk";
    }
    return {
      action: act,
      emotion: line.emotion,
      isSpeaking: true,
    };
  }

  // Listening characters stay calm, attentive, and grounded unless the story genuinely calls for cheering/dancing
  let react: ReactionAction = line.otherAction;
  if (react === "bounce") {
    react = "idle";
  } else if (react === "dance" && !storyCallsForDance(text, heading, styleId)) {
    react = "idle";
  } else if (react === "wave" && !/\b(hi|hello|hey|bye|goodbye|habari|mambo|salamu|kwaheri|welcome|karibu)\b/i.test(text)) {
    react = "idle";
  }

  const listenerEmotion: CartoonEmotion =
    line.action === "laugh" || line.emotion === "laugh"
      ? "laugh"
      : line.emotion === "surprised"
        ? "surprised"
        : "happy";

  return {
    action: react,
    emotion: listenerEmotion,
    isSpeaking: false,
  };
}

/**
 * Finds who a character should look toward so actors genuinely make eye contact
 * during conversations instead of staring blankly forward.
 */
function resolvePartnerIndex(rigs: FruitRig[], i: number, speakerIdx: number, count: number): number {
  if (count <= 1) return -1;
  if (speakerIdx >= 0 && i !== speakerIdx) return speakerIdx;
  // Speaker looks directly at the nearest scene partner across center stage
  if (speakerIdx === i) {
    const myX = getBaseStageSlot(i, count).x;
    let best = -1;
    let bestScore = Infinity;
    for (let j = 0; j < count; j++) {
      if (j === i) continue;
      const dx = getBaseStageSlot(j, count).x - myX;
      // Prefer facing slightly inward across the conversation arc
      const inwardBonus = (myX < 0 && dx > 0) || (myX > 0 && dx < 0) ? -1.5 : 0;
      const dist = Math.abs(dx) + inwardBonus;
      if (dist < bestScore) {
        bestScore = dist;
        best = j;
      }
    }
    return best;
  }
  // Title / narrator: actors subtly angle toward the center of the ensemble
  return i === 0 ? 1 : 0;
}

/**
 * Computes purposeful, grounded, feature-animation body mechanics.
 * Every movement is tied to dialogue, gaze, breathing, weight shift, or a clear destination mark.
 */
function computeActionPose(
  action: CartoonAction | ReactionAction,
  emotion: CartoonEmotion,
  isSpeaking: boolean,
  isTitle: boolean,
  mouthOpen: number,
  localElapsed: number,
  timeSec: number,
  slot: { x: number; z: number },
  seed: number,
  index: number,
  count: number,
  lookYaw: number
): PoseState {
  // Subtle natural breathing & alive contrapposto stance (no bouncing or rubbery warping)
  const breath = Math.sin(timeSec * 1.65 + seed) * 0.008;
  const weightSway = Math.sin(timeSec * 0.62 + seed) * 0.018;
  const sideBias = index % 2 === 0 ? 1 : -1;

  // Root turns modestly toward conversation partner, head finishes the gaze cleanly
  const clampedLook = clamp(lookYaw, -1.05, 1.05);
  const bodyAim = isTitle ? clamp(-slot.x * 0.14, -0.34, 0.34) : clampedLook * 0.56;
  const headAim = isTitle ? clamp(-slot.x * 0.06, -0.14, 0.14) : clampedLook * 0.44;

  // Base poised standing actor posture
  const p: PoseState = {
    x: slot.x,
    z: slot.z,
    rootY: 0,
    rootYaw: bodyAim,
    pelvisY: -0.008, // slightly relaxed knees (never hyper-extended robot straight)
    pelvisRotX: 0.01,
    pelvisRotZ: sideBias * 0.028 + weightSway * 0.5, // confident natural hip tilt
    torsoRotX: 0.015 + breath * 0.6,
    torsoRotY: -sideBias * 0.03 + Math.sin(timeSec * 0.48 + seed) * 0.025,
    torsoRotZ: -sideBias * 0.022 - weightSway * 0.35, // counter-balance shoulder line (contrapposto)
    torsoScaleX: 1 - breath * 0.35,
    torsoScaleY: 1 + breath * 0.75,
    headRotX: -0.015 + Math.sin(timeSec * 1.15 + seed) * 0.016,
    headRotY: headAim,
    headRotZ: Math.sin(timeSec * 0.55 + seed) * 0.024,
    // Natural relaxed arms hanging softly alongside tailored jacket
    armLX: -0.06,
    armLZ: -0.14,
    elbowLX: -0.22,
    forearmTwistL: 0.08,
    wristLX: 0.04,
    fingerCurlL: -0.28,
    armRX: -0.06,
    armRZ: 0.14,
    elbowRX: -0.22,
    forearmTwistR: -0.08,
    wristRX: 0.04,
    fingerCurlR: -0.28,
    // Slightly staggered grounded stance with planted heels
    legLX: sideBias > 0 ? -0.05 : 0.02,
    kneeLX: sideBias > 0 ? 0.09 : 0.04,
    ankleLX: sideBias > 0 ? -0.04 : -0.06,
    legRX: sideBias > 0 ? 0.02 : -0.05,
    kneeRX: sideBias > 0 ? 0.04 : 0.09,
    ankleRX: sideBias > 0 ? -0.06 : -0.04,
    browLiftL: 0,
    browTiltL: 0,
    browLiftR: 0,
    browTiltR: 0,
    eyeOpen: 1,
    happySquint: 0,
    gazeYaw: isTitle ? -slot.x * 0.04 : clampedLook * 0.22,
    gazePitch: 0,
    smile: isSpeaking ? 0.28 : 0.34,
  };

  // Gentle confident greeting hand on title lead only (not frantic flapping)
  if (isTitle) {
    if (index === 0) {
      const waveFade = smoothstep(0.2, 0.9, localElapsed) * (1 - smoothstep(2.6, 3.6, localElapsed));
      p.armRX = lerp(-0.08, -0.58, waveFade);
      p.armRZ = lerp(0.15, 0.62, waveFade);
      p.elbowRX = lerp(-0.24, -1.05, waveFade);
      p.wristRX = Math.sin(timeSec * 3.8) * 0.12 * waveFade;
      p.smile = 0.5;
    } else if (index === count - 1) {
      // Relaxed poised elbow rest
      p.armLX = -0.18;
      p.elbowLX = -0.42;
      p.armLZ = -0.16;
    }
  } else if (action === "walk" || action === "run") {
    // Purposeful entrance/repositioning: move smoothly from an entry mark TO the actor's stage mark,
    // decelerate naturally, plant both feet, turn to partner, and deliver dialogue cleanly.
    const isRun = action === "run";
    const travelDur = isRun ? 1.55 : 2.35;
    const u = clamp(localElapsed / travelDur, 0, 1);
    const travelT = smoothstep(0, 1, u);
    const moveDir = slot.x >= 0 ? 1 : -1;
    const startX = slot.x + moveDir * (isRun ? 2.4 : 1.75);
    const startZ = slot.z - (isRun ? 0.95 : 0.62);

    p.x = lerp(startX, slot.x, travelT);
    p.z = lerp(startZ, slot.z, travelT);

    // Compute exact heading velocity vector while walking, then blend smoothly to face partner on arrival
    const speedFactor = Math.sin(u * Math.PI); // 0 → 1 → 0 smooth acceleration & deceleration
    const dirYaw = Math.atan2(slot.x - startX, slot.z - startZ);
    const arriveBlend = smoothstep(0.68, 1.0, u);
    p.rootYaw = lerpAngle(dirYaw, bodyAim, arriveBlend);

    // Realistic biomechanical gait cycle that decays smoothly to 0 as feet plant
    const strideFreq = isRun ? 10.6 : 5.4;
    const gait = localElapsed * strideFreq + seed * 0.4;
    const s = Math.sin(gait);
    const c = Math.cos(gait);
    const w = clamp(speedFactor * 1.45, 0, 1);

    p.pelvisY = -0.008 + Math.abs(s) * (isRun ? 0.085 : 0.048) * w;
    p.pelvisRotZ = s * (isRun ? 0.075 : 0.055) * w;
    p.torsoRotY = -s * (isRun ? 0.16 : 0.11) * w + (1 - w) * p.torsoRotY;
    p.torsoRotX = lerp(p.torsoRotX, isRun ? 0.19 : 0.06, w);
    p.headRotX = lerp(p.headRotX, isRun ? -0.14 : -0.02, w);
    p.headRotY = lerpAngle(0, headAim, arriveBlend);

    // Thigh swing, knee bend on swing leg, heel-toe ankle roll
    const thighAmp = isRun ? 0.72 : 0.44;
    const kneeAmp = isRun ? 0.85 : 0.5;
    p.legLX = lerp(p.legLX, -s * thighAmp, w);
    p.kneeLX = lerp(p.kneeLX, Math.max(0.06, c * kneeAmp + (isRun ? 0.25 : 0.14)), w);
    p.ankleLX = lerp(p.ankleLX, s * 0.22 - c * 0.14, w);

    p.legRX = lerp(p.legRX, s * thighAmp, w);
    p.kneeRX = lerp(p.kneeRX, Math.max(0.06, -c * kneeAmp + (isRun ? 0.25 : 0.14)), w);
    p.ankleRX = lerp(p.ankleRX, -s * 0.22 + c * 0.14, w);

    // Counter-phase arm swing with relaxed bent elbows & natural soft fist curl
    const armAmp = isRun ? 0.72 : 0.42;
    p.armLX = lerp(p.armLX, s * armAmp, w);
    p.elbowLX = lerp(p.elbowLX, isRun ? -1.18 : -0.36 - Math.max(0, -s) * 0.22, w);
    p.fingerCurlL = lerp(p.fingerCurlL, isRun ? -0.95 : -0.45, w);
    p.armRX = lerp(p.armRX, -s * armAmp, w);
    p.elbowRX = lerp(p.elbowRX, isRun ? -1.18 : -0.36 - Math.max(0, s) * 0.22, w);
    p.fingerCurlR = lerp(p.fingerCurlR, isRun ? -0.95 : -0.45, w);

    // Once arrived, smoothly transition into attentive speaking gestures
    if (isSpeaking && arriveBlend > 0.25) {
      const talkW = smoothstep(0.25, 0.9, arriveBlend);
      p.armRX = lerp(p.armRX, -0.44 - mouthOpen * 0.22, talkW);
      p.armRZ = lerp(p.armRZ, 0.24, talkW);
      p.elbowRX = lerp(p.elbowRX, -0.82 - mouthOpen * 0.2, talkW);
      p.fingerCurlR = lerp(p.fingerCurlR, -0.12, talkW);
      p.forearmTwistR = lerp(p.forearmTwistR, -0.42, talkW);
    }
  } else if (action === "dance") {
    // Grounded, stylish groove step (zero silly 360 spinning or frantic flailing)
    const beat = timeSec * 4.4 + seed * 0.6;
    const step = Math.sin(beat * 0.5);
    p.x = slot.x + step * 0.18;
    p.pelvisY = -0.025 - Math.abs(Math.sin(beat)) * 0.032;
    p.pelvisRotZ = step * 0.085;
    p.torsoRotY = step * 0.16;
    p.torsoRotZ = -step * 0.065;
    p.headRotY = headAim + Math.sin(beat * 0.5 + 0.5) * 0.1;
    p.headRotX = Math.sin(beat) * 0.045;
    p.armLX = -0.36 + Math.sin(beat) * 0.18;
    p.armLZ = -0.32 - Math.abs(step) * 0.18;
    p.elbowLX = -0.78 + Math.cos(beat) * 0.16;
    p.armRX = -0.36 - Math.sin(beat) * 0.18;
    p.armRZ = 0.32 + Math.abs(step) * 0.18;
    p.elbowRX = -0.78 - Math.cos(beat) * 0.16;
    p.legLX = step * 0.12;
    p.kneeLX = 0.12 + Math.max(0, Math.sin(beat)) * 0.16;
    p.legRX = -step * 0.12;
    p.kneeRX = 0.12 + Math.max(0, -Math.sin(beat)) * 0.16;
    p.smile = 0.62;
  } else if (action === "jump" || action === "celebrate") {
    // Story-triggered single celebratory hop with clean landing (never loops infinitely!)
    if (localElapsed < 0.85) {
      if (localElapsed < 0.18) {
        const k = smoothstep(0, 0.18, localElapsed);
        p.pelvisY = -0.14 * k;
        p.torsoRotX = 0.14 * k;
        p.kneeLX = 0.42 * k;
        p.kneeRX = 0.42 * k;
        p.legLX = -0.22 * k;
        p.legRX = -0.22 * k;
        p.armLX = 0.24 * k;
        p.armRX = 0.24 * k;
      } else if (localElapsed < 0.62) {
        const u = (localElapsed - 0.18) / 0.44;
        const arc = Math.sin(u * Math.PI);
        p.rootY = arc * 0.52;
        p.armLZ = lerp(-0.18, -1.65, arc);
        p.armRZ = lerp(0.18, 1.65, arc);
        p.armLX = -0.32;
        p.armRX = -0.32;
        p.elbowLX = -0.4;
        p.elbowRX = -0.4;
        p.legLX = 0.14 * arc;
        p.kneeLX = 0.34 * arc;
        p.legRX = -0.12 * arc;
        p.kneeRX = 0.26 * arc;
      } else {
        const k = 1 - smoothstep(0.62, 0.85, localElapsed);
        p.pelvisY = -0.1 * k;
        p.kneeLX = 0.32 * k;
        p.kneeRX = 0.32 * k;
        p.armLZ = lerp(-0.18, -0.75, k);
        p.armRZ = lerp(0.18, 0.75, k);
      }
    } else {
      // Settled confident standing cheer / smile after landing
      p.armRX = -0.42;
      p.armRZ = 0.28;
      p.elbowRX = -0.82;
      p.smile = 0.74;
    }
    p.smile = Math.max(p.smile, 0.76);
  } else if (action === "laugh") {
    // Natural amused chuckle — shoulders softly rise/fall, head tilts slightly back, warm squint
    const ch = timeSec * 8.2 + seed;
    const chuckle = Math.sin(ch);
    p.torsoRotX = -0.09 + chuckle * 0.032;
    p.headRotX = -0.11 + chuckle * 0.045;
    p.headRotZ = 0.05 + Math.sin(ch * 0.5) * 0.035;
    p.pelvisY = -0.015 + chuckle * 0.008;
    p.armLX = -0.34;
    p.armLZ = -0.12;
    p.elbowLX = -0.95 + chuckle * 0.06;
    p.armRX = -0.34;
    p.armRZ = 0.12;
    p.elbowRX = -0.95 - chuckle * 0.06;
    p.happySquint = 0.78;
    p.smile = 0.92;
  } else if (action === "wave") {
    // Natural polite greeting wave (open palm, calm wrist oscillation)
    p.armRX = -0.58;
    p.armRZ = 0.68;
    p.elbowRX = -1.12;
    p.forearmTwistR = -0.45;
    p.wristRX = Math.sin(timeSec * 4.4 + seed) * 0.16;
    p.fingerCurlR = -0.04;
    p.headRotZ = 0.04;
    p.smile = 0.56;
  } else if (action === "clap") {
    // Graceful applause at chest height
    const c = Math.abs(Math.sin(timeSec * 5.6 + seed));
    p.armLX = -0.78;
    p.armRX = -0.78;
    p.armLZ = -0.32 + c * 0.28;
    p.armRZ = 0.32 - c * 0.28;
    p.elbowLX = -0.92;
    p.elbowRX = -0.92;
    p.torsoRotX = 0.04 + c * 0.015;
    p.smile = 0.58;
  }

  // ---- NATURAL DIALOGUE-DRIVEN ACTING (for speakers) ----
  if (isSpeaking && (action === "talk" || action === "idle")) {
    const g = timeSec * 2.15 + seed;
    const emphasis = smoothstep(0.12, 0.72, mouthOpen);
    // Expressive asymmetric hands matching speech rhythm (never mirrored stiff robot arms)
    const leadIsRight = index % 2 === 0;
    const mainArmX = -0.38 - emphasis * 0.28 + Math.sin(g) * 0.1;
    const mainArmZ = 0.22 + emphasis * 0.12;
    const mainElbow = -0.78 - emphasis * 0.28 + Math.cos(g * 1.1) * 0.08;
    const offArmX = -0.18 - emphasis * 0.1 + Math.cos(g * 0.85) * 0.06;
    const offArmZ = 0.16;
    const offElbow = -0.45 - Math.sin(g * 0.8) * 0.08;

    if (leadIsRight) {
      p.armRX = mainArmX;
      p.armRZ = mainArmZ;
      p.elbowRX = mainElbow;
      p.forearmTwistR = -0.38 - emphasis * 0.22;
      p.wristRX = -0.12 + emphasis * 0.18 + Math.sin(g * 1.5) * 0.06;
      p.fingerCurlR = -0.06 - (1 - emphasis) * 0.24;
      p.armLX = offArmX;
      p.armLZ = -offArmZ;
      p.elbowLX = offElbow;
      p.forearmTwistL = 0.24;
      p.wristLX = 0.06;
      p.fingerCurlL = -0.22;
    } else {
      p.armLX = mainArmX;
      p.armLZ = -mainArmZ;
      p.elbowLX = mainElbow;
      p.forearmTwistL = 0.38 + emphasis * 0.22;
      p.wristLX = -0.12 + emphasis * 0.18 + Math.sin(g * 1.5) * 0.06;
      p.fingerCurlL = -0.06 - (1 - emphasis) * 0.24;
      p.armRX = offArmX;
      p.armRZ = offArmZ;
      p.elbowRX = offElbow;
      p.forearmTwistR = -0.24;
      p.wristRX = 0.06;
      p.fingerCurlR = -0.22;
    }

    // Confident conversational head cadence & subtle torso engagement
    p.torsoRotY += Math.sin(g * 0.6) * 0.045;
    p.torsoRotX += emphasis * 0.028;
    p.headRotY = headAim + Math.sin(g * 0.8) * 0.055;
    p.headRotX = -0.015 - emphasis * 0.04 + Math.sin(g * 1.25) * 0.028;
    p.headRotZ = Math.sin(g * 0.72) * 0.04;
  } else if (isSpeaking && action !== "laugh") {
    p.headRotX += -mouthOpen * 0.032;
  }

  // ---- ATTENTIVE LISTENER ACTING (for silent characters) ----
  if (!isSpeaking && !isTitle && action === "idle") {
    // Occasional gentle understanding nod synced slowly across the line
    const nodPulse = Math.max(0, Math.sin(localElapsed * 1.35 + seed) - 0.65) * 0.18;
    p.headRotX += nodPulse;
    p.headRotY = headAim;
    p.gazeYaw = clampedLook * 0.24;
    // Relaxed poised arm stance (one arm gently bent across lower chest on alternating actors)
    if (index % 2 === 1) {
      p.armLX = -0.22;
      p.elbowLX = -0.58;
      p.armLZ = -0.14;
    } else {
      p.armRX = -0.2;
      p.elbowRX = -0.52;
      p.armRZ = 0.14;
    }
  }

  // ---- SUBTLE REFINED FACIAL EMOTIONS (scaled accurately to new brow/face geometry!) ----
  if (emotion === "surprised") {
    p.browLiftL = 0.034;
    p.browLiftR = 0.034;
    p.eyeOpen = 1.12;
    p.smile = -0.06;
  } else if (emotion === "excited") {
    p.browLiftL = 0.026;
    p.browLiftR = 0.026;
    p.eyeOpen = 1.06;
    p.smile = 0.68;
  } else if (emotion === "cheeky") {
    p.browLiftL = 0.022;
    p.browTiltL = 0.18;
    p.browTiltR = -0.1;
    p.headRotZ += 0.06;
    p.smile = 0.56;
    p.gazeYaw += 0.06;
  } else if (emotion === "shy") {
    p.headRotX += 0.12;
    p.browTiltL = -0.16;
    p.browTiltR = 0.16;
    p.gazePitch = -0.08;
    p.smile = 0.22;
  } else if (emotion === "laugh") {
    p.happySquint = Math.max(p.happySquint, 0.78);
    p.browLiftL = 0.018;
    p.browLiftR = 0.018;
    p.smile = 0.92;
  }

  // Natural periodic blink
  const blinkCycle = (timeSec + seed * 1.43) % 4.1;
  if (blinkCycle > 3.93 && p.happySquint < 0.45) {
    const bp = (blinkCycle - 3.93) / 0.17;
    p.eyeOpen = Math.max(0.05, Math.abs(Math.cos(bp * Math.PI)));
  }

  return p;
}

function blendPoses(a: PoseState, b: PoseState, t: number): PoseState {
  return {
    x: lerp(a.x, b.x, t),
    z: lerp(a.z, b.z, t),
    rootY: lerp(a.rootY, b.rootY, t),
    rootYaw: lerpAngle(a.rootYaw, b.rootYaw, t),
    pelvisY: lerp(a.pelvisY, b.pelvisY, t),
    pelvisRotX: lerp(a.pelvisRotX, b.pelvisRotX, t),
    pelvisRotZ: lerp(a.pelvisRotZ, b.pelvisRotZ, t),
    torsoRotX: lerp(a.torsoRotX, b.torsoRotX, t),
    torsoRotY: lerp(a.torsoRotY, b.torsoRotY, t),
    torsoRotZ: lerp(a.torsoRotZ, b.torsoRotZ, t),
    torsoScaleX: lerp(a.torsoScaleX, b.torsoScaleX, t),
    torsoScaleY: lerp(a.torsoScaleY, b.torsoScaleY, t),
    headRotX: lerp(a.headRotX, b.headRotX, t),
    headRotY: lerp(a.headRotY, b.headRotY, t),
    headRotZ: lerp(a.headRotZ, b.headRotZ, t),
    armLX: lerp(a.armLX, b.armLX, t),
    armLZ: lerp(a.armLZ, b.armLZ, t),
    elbowLX: lerp(a.elbowLX, b.elbowLX, t),
    forearmTwistL: lerp(a.forearmTwistL, b.forearmTwistL, t),
    wristLX: lerp(a.wristLX, b.wristLX, t),
    fingerCurlL: lerp(a.fingerCurlL, b.fingerCurlL, t),
    armRX: lerp(a.armRX, b.armRX, t),
    armRZ: lerp(a.armRZ, b.armRZ, t),
    elbowRX: lerp(a.elbowRX, b.elbowRX, t),
    forearmTwistR: lerp(a.forearmTwistR, b.forearmTwistR, t),
    wristRX: lerp(a.wristRX, b.wristRX, t),
    fingerCurlR: lerp(a.fingerCurlR, b.fingerCurlR, t),
    legLX: lerp(a.legLX, b.legLX, t),
    kneeLX: lerp(a.kneeLX, b.kneeLX, t),
    ankleLX: lerp(a.ankleLX, b.ankleLX, t),
    legRX: lerp(a.legRX, b.legRX, t),
    kneeRX: lerp(a.kneeRX, b.kneeRX, t),
    ankleRX: lerp(a.ankleRX, b.ankleRX, t),
    browLiftL: lerp(a.browLiftL, b.browLiftL, t),
    browTiltL: lerp(a.browTiltL, b.browTiltL, t),
    browLiftR: lerp(a.browLiftR, b.browLiftR, t),
    browTiltR: lerp(a.browTiltR, b.browTiltR, t),
    eyeOpen: lerp(a.eyeOpen, b.eyeOpen, t),
    happySquint: lerp(a.happySquint, b.happySquint, t),
    gazeYaw: lerp(a.gazeYaw, b.gazeYaw, t),
    gazePitch: lerp(a.gazePitch, b.gazePitch, t),
    smile: lerp(a.smile, b.smile, t),
  };
}

function applyPoseToRig(rig: FruitRig, p: PoseState, mouthOpen: number, isLaughing: boolean, timeSec: number) {
  rig.root.position.set(p.x, p.rootY, p.z);
  rig.root.rotation.y = p.rootYaw;

  // Grounded contact shadow stays glued to stage floor & softens softly during rare story jumps
  rig.contactShadow.position.y = 0.015 - p.rootY;
  const shScale = Math.max(0.55, 1 - p.rootY * 0.42);
  rig.contactShadow.scale.set(shScale, shScale, 1);
  (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.22, 0.58 - p.rootY * 0.25);

  rig.pelvis.position.y = rig.hipY + p.pelvisY;
  rig.pelvis.rotation.set(p.pelvisRotX, 0, p.pelvisRotZ);

  rig.torso.rotation.set(p.torsoRotX, p.torsoRotY, p.torsoRotZ);
  rig.torso.scale.set(p.torsoScaleX, p.torsoScaleY, p.torsoScaleX);

  rig.headRig.rotation.set(p.headRotX, p.headRotY, p.headRotZ);

  // Subtle botanical crown follow-through
  if (rig.crownGroup) {
    rig.crownGroup.rotation.z = -p.torsoRotZ * 0.7 + Math.sin(timeSec * 2.2 + rig.id.length) * 0.025;
    rig.crownGroup.rotation.x = -p.torsoRotX * 0.45;
  }

  // Arms, elbows, forearm rotation, wrists, and articulated curling fingers
  rig.armL.upper.rotation.set(p.armLX, 0, p.armLZ);
  rig.armL.lower.rotation.set(p.elbowLX, p.forearmTwistL, 0);
  rig.armL.end.rotation.set(p.wristLX, 0, 0);
  if (rig.armL.fingerGroups) {
    for (let f = 0; f < rig.armL.fingerGroups.length; f++) {
      rig.armL.fingerGroups[f].rotation.x = p.fingerCurlL * (0.85 + f * 0.09);
    }
  }
  if (rig.armL.thumbGroup) {
    rig.armL.thumbGroup.rotation.x = -p.fingerCurlL * 0.28;
  }

  rig.armR.upper.rotation.set(p.armRX, 0, p.armRZ);
  rig.armR.lower.rotation.set(p.elbowRX, p.forearmTwistR, 0);
  rig.armR.end.rotation.set(p.wristRX, 0, 0);
  if (rig.armR.fingerGroups) {
    for (let f = 0; f < rig.armR.fingerGroups.length; f++) {
      rig.armR.fingerGroups[f].rotation.x = p.fingerCurlR * (0.85 + f * 0.09);
    }
  }
  if (rig.armR.thumbGroup) {
    rig.armR.thumbGroup.rotation.x = -p.fingerCurlR * 0.28;
  }

  // Legs, knees, ankles
  rig.legL.upper.rotation.set(p.legLX, 0, 0);
  rig.legL.lower.rotation.set(p.kneeLX, 0, 0);
  rig.legL.end.rotation.set(p.ankleLX, 0, 0);
  rig.legR.upper.rotation.set(p.legRX, 0, 0);
  rig.legR.lower.rotation.set(p.kneeRX, 0, 0);
  rig.legR.end.rotation.set(p.ankleRX, 0, 0);

  // Live eye-gaze tracking with subtle natural micro-saccades for living presence
  const saccadeX = Math.sin(timeSec * 2.3 + rig.id.length * 1.9) * 0.014;
  const saccadeY = Math.cos(timeSec * 1.7 + rig.id.length * 1.1) * 0.008;
  const gy = clamp(p.gazeYaw + saccadeX, -0.22, 0.22);
  const gp = clamp(p.gazePitch + saccadeY, -0.14, 0.14);
  rig.pupilL.rotation.set(-gp, gy, 0);
  rig.pupilR.rotation.set(-gp, gy, 0);

  // Eyelids: open, blink, or warm happy smile squint
  const topOpenAngle = lerp(-0.08, -1.25, Math.min(1, p.eyeOpen));
  const botSquintAngle = lerp(1.25, 0.34, p.happySquint);
  rig.eyelidTopL.rotation.x = p.happySquint > 0.45 ? -0.88 : topOpenAngle;
  rig.eyelidTopR.rotation.x = rig.eyelidTopL.rotation.x;
  rig.eyelidBotL.rotation.x = botSquintAngle;
  rig.eyelidBotR.rotation.x = botSquintAngle;

  // Eyebrows (scaled delicately to new baseBrowY = 0.132)
  rig.browL.position.y = rig.baseBrowY + p.browLiftL;
  rig.browL.rotation.z = -0.06 + p.browTiltL;
  rig.browR.position.y = rig.baseBrowY + p.browLiftR;
  rig.browR.rotation.z = 0.06 + p.browTiltR;

  // Natural proportionate 3D lip-sync mouth deformation with subtle vowel-width co-articulation
  const m = isLaughing ? Math.max(0.72, mouthOpen) : mouthOpen;
  const vowelSpread = Math.sin(timeSec * 6.8 + rig.id.length) * 0.08 * m;
  rig.mouthInner.scale.set(
    0.98 + m * 0.18 + vowelSpread + Math.max(0, p.smile) * 0.16,
    0.16 + m * 0.88,
    0.4
  );
  rig.mouthUpperLip.position.y = m * 0.015 + p.smile * 0.006;
  rig.mouthLowerLip.position.y = -m * 0.044 + p.smile * 0.004;
  rig.mouthLowerLip.scale.set(1 + vowelSpread * 0.6 + Math.max(0, p.smile) * 0.08, 1 + m * 0.14, 1);
  rig.mouthTeeth.visible = m > 0.12 || p.smile > 0.46;
  rig.mouthTeeth.position.y = 0.001 + m * 0.004 + Math.max(0, p.smile) * 0.002;
  rig.mouthTongue.visible = m > 0.18;
  rig.mouthTongue.position.y = -0.008 - m * 0.022;
  rig.mouthGroup.scale.set(
    1.0 + m * 0.04 + vowelSpread * 0.45 + Math.max(0, p.smile) * 0.08,
    0.94 + m * 0.13,
    1
  );
}

/**
 * Smoothly interpolates the ~20Hz audio amplitude envelope across 24/30fps frames
 * so mouth motion flows naturally without choppy stepped snapping.
 */
export function evaluateMouthOpen(segment: CartoonTimelineSegment, localElapsed: number): number {
  if (segment.type !== "line" || !segment.line || segment.line.speakerId === "narrator") return 0;
  const env = segment.line.lipSyncEnvelope;
  if (env && env.length > 0) {
    const exact = localElapsed * 20;
    const i0 = Math.min(env.length - 1, Math.max(0, Math.floor(exact)));
    const i1 = Math.min(env.length - 1, i0 + 1);
    const frac = Math.max(0, Math.min(1, exact - i0));
    const smooth = frac * frac * (3 - 2 * frac);
    const raw = env[i0] + (env[i1] - env[i0]) * smooth;
    // Slight speech ease-in/out at clip edges prevents popped open jaws
    const edgeIn = smoothstep(0, 0.08, localElapsed);
    const edgeOut = 1 - smoothstep(Math.max(0.1, segment.durationSec - 0.18), segment.durationSec, localElapsed);
    return clamp(raw * edgeIn * edgeOut, 0, 1);
  }
  return 0.18 + 0.56 * Math.abs(Math.sin(localElapsed * 10.6) * Math.cos(localElapsed * 3.8));
}

export function animateCastRigs(
  rigs: FruitRig[],
  segment: CartoonTimelineSegment,
  prevSegment: CartoonTimelineSegment | null,
  localElapsed: number,
  timeSec: number,
  styleId?: CartoonStyleId
): { speakerWorldPos: THREE.Vector3; mouthOpen: number } {
  const count = rigs.length;
  const isTitle = segment.type === "title" || !segment.line;
  const mouthOpen = evaluateMouthOpen(segment, localElapsed);
  const speakerIdx = segment.line ? rigs.findIndex((r) => r.id === segment.line!.speakerId) : -1;
  const speakerSlot = speakerIdx >= 0 ? getBaseStageSlot(speakerIdx, count) : { x: 0, z: 0 };
  const blendT = prevSegment ? smoothstep(0, 0.56, localElapsed) : 1;

  // Reuse module-scope speaker vector for zero GC allocations during playback/export
  const speakerWorldPos = _speakerWorldPos.set(speakerSlot.x, 2.24, speakerSlot.z);

  rigs.forEach((rig, i) => {
    const slot = getBaseStageSlot(i, count);
    const partnerIdx = resolvePartnerIndex(rigs, i, speakerIdx, count);
    const partnerSlot = partnerIdx >= 0 ? getBaseStageSlot(partnerIdx, count) : { x: 0, z: 1.5 };

    // Calculate true angle toward conversation partner (zero blind forward staring!)
    const dx = partnerSlot.x - slot.x;
    const dz = Math.max(1.1, partnerSlot.z - slot.z + 2.1);
    const lookYaw = count <= 1 ? 0 : Math.atan2(dx, dz);

    const cur = getSegmentActionForCast(segment, rig.id, i, styleId);
    const curPose = computeActionPose(
      cur.action,
      cur.emotion,
      cur.isSpeaking,
      isTitle,
      cur.isSpeaking ? mouthOpen : 0,
      localElapsed,
      timeSec,
      slot,
      i * 1.9,
      i,
      count,
      lookYaw
    );

    let finalPose = curPose;
    if (prevSegment && blendT < 0.999) {
      const prev = getSegmentActionForCast(prevSegment, rig.id, i, styleId);
      const prevIsTitle = prevSegment.type === "title" || !prevSegment.line;
      const prevPose = computeActionPose(
        prev.action,
        prev.emotion,
        false,
        prevIsTitle,
        0,
        2.5, // settled end pose of previous segment
        timeSec - 0.12,
        slot,
        i * 1.9,
        i,
        count,
        lookYaw
      );
      finalPose = blendPoses(prevPose, curPose, blendT);
    }

    const isLaughing = cur.action === "laugh" || cur.emotion === "laugh";
    applyPoseToRig(rig, finalPose, cur.isSpeaking ? mouthOpen : 0, isLaughing, timeSec);

    if (i === speakerIdx) {
      speakerWorldPos.set(finalPose.x, rig.headWorldOffsetY + finalPose.rootY, finalPose.z);
    }
  });

  return { speakerWorldPos, mouthOpen };
}

export interface CameraTarget {
  pos: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
}

const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _curShotPos = new THREE.Vector3();
const _curShotLook = new THREE.Vector3();
const _prevShotPos = new THREE.Vector3();
const _prevShotLook = new THREE.Vector3();
const _speakerWorldPos = new THREE.Vector3();

/**
 * Movie-directed camera blocking framed cleanly for ~2.65-unit tall outfitted characters
 * (eye level ≈ 2.22, shoulders ≈ 1.66, full body centered around y = 1.44).
 * Zero per-frame heap allocations for smooth Android Chrome frame pacing.
 */
function computeShotInto(
  shotType: ActiveShotType,
  speakerPos: THREE.Vector3,
  isVertical: boolean,
  timeSec: number,
  localElapsed: number,
  outPos: THREE.Vector3,
  outLook: THREE.Vector3
): number {
  const breatheX = Math.sin(timeSec * 0.42) * 0.06;
  const breatheY = Math.cos(timeSec * 0.34) * 0.03;
  const dScale = isVertical ? 1.32 : 1.0;

  if (shotType === "closeup") {
    const push = Math.min(0.28, localElapsed * 0.055);
    const sideOffset = speakerPos.x >= 0 ? -0.45 : 0.45;
    outPos.set(
      speakerPos.x * 0.88 + sideOffset + breatheX * 0.35,
      speakerPos.y + 0.08 + breatheY * 0.4,
      speakerPos.z + (3.2 - push) * dScale
    );
    outLook.set(speakerPos.x, speakerPos.y - 0.14, speakerPos.z);
    return isVertical ? 36 : 33;
  }
  if (shotType === "medium") {
    // Classic waist-to-knee vertical framing leaving generous room above subtitle card
    const drift = Math.sin(localElapsed * 0.35) * 0.14;
    outPos.set(
      speakerPos.x * 0.72 + drift + breatheX * 0.45,
      speakerPos.y - 0.12 + breatheY * 0.4,
      speakerPos.z + 3.65 * dScale
    );
    outLook.set(speakerPos.x * 0.78, 1.88, speakerPos.z);
    return isVertical ? 38 : 35;
  }
  if (shotType === "tracking") {
    const glide = clamp(localElapsed * 0.48 - 0.65, -0.75, 0.75);
    outPos.set(speakerPos.x * 0.6 + glide * 0.45 + breatheX, 1.98 + breatheY, 5.75 * dScale);
    outLook.set(speakerPos.x * 0.68, 1.48, speakerPos.z);
    return isVertical ? 43 : 39;
  }
  if (shotType === "low") {
    outPos.set(speakerPos.x * 0.48 - 1.1 + breatheX, 1.16 + breatheY * 0.35, 5.25 * dScale);
    outLook.set(speakerPos.x * 0.48, 1.82, speakerPos.z);
    return isVertical ? 44 : 40;
  }
  if (shotType === "twoshot") {
    const side = speakerPos.x >= 0 ? -1 : 1;
    outPos.set(side * 1.45 + breatheX, 1.96 + breatheY, 5.3 * dScale);
    outLook.set(speakerPos.x * 0.35, 1.54, speakerPos.z);
    return isVertical ? 42 : 37;
  }
  // Balanced establishing wide shot capturing full outfits from shoes up to café ceiling with safe subtitle clearance
  const arc = Math.sin(timeSec * 0.2) * 0.72;
  outPos.set(arc + breatheX, 2.02 + breatheY, 6.75 * dScale);
  outLook.set(0, 1.46, -0.45);
  return isVertical ? 46 : 41;
}

export type ActiveShotType = "wide" | "medium" | "closeup" | "tracking" | "low" | "twoshot";

function chooseAutoShot(segment: CartoonTimelineSegment): ActiveShotType {
  if (segment.type === "title" || !segment.line) return "wide";
  const act = segment.line.action;
  if (act === "run" || act === "walk") return "tracking";
  if (act === "celebrate" || act === "jump") return "low";
  const pattern: ActiveShotType[] = ["twoshot", "medium", "closeup", "wide", "medium", "twoshot"];
  return pattern[(segment.sceneIndex * 3 + segment.lineIndex) % pattern.length];
}

export function updateCinematicCamera(
  camera: THREE.PerspectiveCamera,
  segment: CartoonTimelineSegment,
  prevSegment: CartoonTimelineSegment | null,
  speakerPos: THREE.Vector3,
  localElapsed: number,
  timeSec: number,
  cameraMode: CartoonCameraMode,
  isVertical: boolean
): ActiveShotType {
  const shotType: ActiveShotType = cameraMode === "auto" ? chooseAutoShot(segment) : cameraMode;
  const curFov = computeShotInto(shotType, speakerPos, isVertical, timeSec, localElapsed, _curShotPos, _curShotLook);

  if (prevSegment && cameraMode === "auto" && localElapsed < 0.78) {
    const prevType = chooseAutoShot(prevSegment);
    const prevFov = computeShotInto(
      prevType,
      speakerPos,
      isVertical,
      timeSec - 0.15,
      1.5,
      _prevShotPos,
      _prevShotLook
    );
    const t = smoothstep(0, 0.78, localElapsed);
    _camPos.copy(_prevShotPos).lerp(_curShotPos, t);
    _camLook.copy(_prevShotLook).lerp(_curShotLook, t);
    camera.position.copy(_camPos);
    camera.lookAt(_camLook);
    const targetFov = lerp(prevFov, curFov, t);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    return shotType;
  }

  camera.position.copy(_curShotPos);
  camera.lookAt(_curShotLook);
  if (Math.abs(camera.fov - curFov) > 0.05) {
    camera.fov = curFov;
    camera.updateProjectionMatrix();
  }
  return shotType;
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draws crisp cinema title cards, subtle scene tags, and TikTok/Shorts-ready
 * speaker captions directly on top of the rendered 3D WebGL frame.
 */
export function drawCartoonCinemaOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: CartoonProject,
  segment: CartoonTimelineSegment,
  showSubtitles: boolean,
  skipVignette = false
) {
  const isVertical = height > width;

  if (!skipVignette) {
    ctx.save();
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.46,
      Math.min(width, height) * 0.36,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(10,8,16,0.28)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (segment.type === "title") {
    ctx.save();
    const shade = ctx.createLinearGradient(0, 0, 0, height * 0.42);
    shade.addColorStop(0, "rgba(10, 10, 16, 0.72)");
    shade.addColorStop(1, "rgba(10, 10, 16, 0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height * 0.42);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const kicker = Math.round(width * (isVertical ? 0.032 : 0.02));
    ctx.font = `600 ${kicker}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = "#FDE68A";
    ctx.fillText(
      project.language === "sw" ? "Katuni ya 3D · Matunda Yanayoongea" : "3D Animated Short · Talking Fruits",
      width / 2,
      height * 0.09
    );

    const titleSize = Math.round(width * (isVertical ? 0.072 : 0.048));
    ctx.font = `700 ${titleSize}px "Fraunces", Georgia, serif`;
    const lines = wrapTextLines(ctx, project.title, width * 0.84).slice(0, 2);
    lines.forEach((ln, idx) => {
      const y = height * 0.175 + idx * (titleSize * 1.15);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillText(ln, width / 2, y + 3);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(ln, width / 2, y);
    });
    ctx.restore();
    return;
  }

  // Subtle top scene heading
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const labelSize = Math.round(width * (isVertical ? 0.028 : 0.017));
  ctx.font = `600 ${labelSize}px "Plus Jakarta Sans", sans-serif`;
  const heading = `${project.language === "sw" ? "Sehemu" : "Scene"} ${segment.scene.number} · ${segment.scene.heading}`;
  ctx.fillStyle = "rgba(15, 15, 22, 0.56)";
  const hw = Math.min(width * 0.9, ctx.measureText(heading).width + 24);
  roundRectPath(ctx, width * 0.04, height * 0.035, hw, labelSize + 15, 10);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(heading, width * 0.04 + 12, height * 0.035 + 7);
  ctx.restore();

  // Clean TikTok / YouTube Shorts / Reels style lower-third caption card
  if (showSubtitles && segment.line) {
    ctx.save();
    const activeLine = segment.line;
    const isNarrator = activeLine.speakerId === "narrator";
    const fontSize = Math.round(width * (isVertical ? 0.036 : 0.024));
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    const maxW = width * (isVertical ? 0.88 : 0.68);
    const lines = wrapTextLines(ctx, activeLine.text, maxW - 38).slice(0, 3);
    const lineH = fontSize * 1.28;
    const padY = 14;
    const speakerRow = isNarrator ? 0 : fontSize * 0.9;
    const boxH = lines.length * lineH + padY * 2 + speakerRow;
    const boxW = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 44);

    const bx = (width - boxW) / 2;
    const by = height - boxH - height * (isVertical ? 0.042 : 0.05);

    ctx.fillStyle = "rgba(14, 14, 20, 0.78)";
    roundRectPath(ctx, bx, by, boxW, boxH, 16);
    ctx.fill();
    ctx.strokeStyle = isNarrator ? "rgba(251, 191, 36, 0.55)" : "rgba(255, 255, 255, 0.2)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    let ty = by + padY;
    if (!isNarrator) {
      const meta = FRUIT_MAP[activeLine.speakerId as FruitId];
      ctx.font = `700 ${Math.round(fontSize * 0.72)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = meta.primaryColor;
      ctx.fillText(
        (project.language === "sw" ? meta.nameSw : meta.nameEn).toUpperCase(),
        width / 2,
        ty
      );
      ty += speakerRow;
    }

    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = "#FFFFFF";
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, width / 2, ty + idx * lineH);
    });
    ctx.restore();
  }
}
