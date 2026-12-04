import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createRng, lerp, clamp } from './utils.js';

/*
 * Stylised 3D students, built in code to match the SEED character sheet:
 * big round head, large brown eyes with highlights, rosy cheeks, a small smile,
 * messy dark-brown hair, a cream T-shirt, dark-brown shorts and white trainers.
 *
 * Each kid is 1 unit tall (feet at y = 0, facing +Z) with a simple jointed body
 * so the scene can pose it: idle, wave, cheer, clap, kneel (planting), hold
 * (watering can), look up and walk. Same interface as a glTF ModelKid in Kids.js:
 * { root, slot, phase, bones: { handR }, update(dt, weights) }.
 */

export const KID_VARIANTS = {
  // the character sheet, as drawn
  boy: { hair: 'spiky', skin: '#f6c8a6', shirt: '#e9dfcb', bottom: 'shorts', bottomColor: '#4b3c30', seed: 11 },
  // same style, more of the class
  girl: { hair: 'bob', skin: '#eab48d', shirt: '#e9dfcb', bottom: 'skirt', bottomColor: '#4b3c30', clip: '#e0a63a', seed: 23 },
  hijab: { hair: 'hijab', skin: '#e3ab84', shirt: '#e9dfcb', bottom: 'skirt', bottomColor: '#4b3c30', scarf: '#2f5d57', seed: 37 },
  boy2: { hair: 'spiky', skin: '#dfa47c', shirt: '#e9dfcb', bottom: 'shorts', bottomColor: '#4b3c30', seed: 53 },
};

const C = {
  hair: '#3a2a21', brow: '#33241c', iris: '#5b3520', pupil: '#160d07', sclera: '#fbfaf6',
  lips: '#a35d4d', blush: '#f2927f', collar: '#ddd1b8', shoe: '#f2eee7', sole: '#d6cfc4', sock: '#fbf8f2',
};

const HIPS_Y = 0.39; // hip pivot height (standing)
const HEAD = { rx: 0.165, ry: 0.157, rz: 0.153 }; // head ellipsoid radii

/* ---------- small helpers ---------- */
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    const { basic, ...rest } = opts;
    matCache.set(key, basic ? new THREE.MeshBasicMaterial({ color, ...rest }) : new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...rest }));
  }
  return matCache.get(key);
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Point on the head surface at (x, y) on the face, plus its outward normal. */
function onHead(x, y, lift = 0) {
  const k = 1 - (x / HEAD.rx) ** 2 - (y / HEAD.ry) ** 2;
  const z = HEAD.rz * Math.sqrt(Math.max(0, k));
  const n = v3(x / HEAD.rx ** 2, y / HEAD.ry ** 2, z / HEAD.rz ** 2).normalize();
  return { p: v3(x, y, z).addScaledVector(n, lift), n };
}

/** A soft, chunky lock of hair (rounded teardrop), base at the origin pointing along `dir`. */
const LOCK_PROFILE = [[0, 0], [0.7, 0.06], [1, 0.22], [0.95, 0.45], [0.72, 0.68], [0.42, 0.86], [0.14, 0.97], [0, 1]];
function tuft(len, rad, dir, droop, twist, rng, normal) {
  const g = new THREE.LatheGeometry(LOCK_PROFILE.map(([r, y]) => new THREE.Vector2(r * rad, y * len)), 9);
  g.scale(1, 1, 0.62); // flatter, like a clump of hair lying on the head
  // orient: local +Y along the lock, local +Z (the flat side's normal) towards the head's outward normal
  const zAxis = normal.clone().addScaledVector(dir, -normal.dot(dir));
  if (zAxis.lengthSq() < 1e-6) zAxis.set(0, 0, 1).addScaledVector(dir, -dir.z);
  zAxis.normalize();
  const xAxis = new THREE.Vector3().crossVectors(dir, zAxis).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, dir, zAxis));
  // bend towards gravity (expressed in the tuft's own frame) plus a little twist
  const down = v3(0, -1, 0).applyQuaternion(q.clone().invert());
  const side = rng.range(-1, 1) * twist;
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / len;
    const b = t * t;
    p.setX(i, p.getX(i) + (down.x * droop + side) * b);
    p.setZ(i, p.getZ(i) + down.z * droop * b);
    p.setY(i, p.getY(i) + Math.min(0, down.y) * droop * b * 0.3);
  }
  g.applyQuaternion(q);
  g.computeVertexNormals();
  return g;
}

/** Unit direction on the head from azimuth (0 = front, +X to the right) and elevation. */
const headDir = (az, el) => v3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
const downTangent = (n) => v3(0, -1, 0).addScaledVector(n, n.y).normalize();

/* ---------- hair styles (all in head-local space, head centre at origin) ---------- */
function hairGeometry(style, rng) {
  const parts = [];
  const add = (g) => parts.push(g);
  const cap = (r, thetaLen) => {
    const g = new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, thetaLen);
    g.scale(1.03, 1, 1.03);
    g.translate(0, 0.008, -0.004);
    return g;
  };
  const back = (r, from, to, phiTrim) => {
    const g = new THREE.SphereGeometry(r, 40, 20, Math.PI + phiTrim, Math.PI - phiTrim * 2, from, to - from);
    g.scale(1.03, 1, 1.04);
    return g;
  };
  const place = (az, el, len, rad, mixN, mixDown, droop, twist, sideways = 0) => {
    const n = headDir(az, el);
    const dir = n.clone().multiplyScalar(mixN).addScaledVector(downTangent(n), mixDown);
    if (sideways) dir.x += sideways;
    dir.normalize();
    const g = tuft(len, rad, dir, droop, twist, rng, n);
    g.translate(...n.clone().multiplyScalar(0.156).toArray());
    add(g);
  };

  // layered locks: a smooth base keeps the scalp covered, the locks give the shape
  const layer = (n, azFrom, azTo, elFrom, elTo, lenFrom, lenTo, radFrom, radTo, mixN, droop, messy) => {
    for (let i = 0; i < n; i++) {
      const az = lerp(azFrom, azTo, (i + rng.range(0.15, 0.85)) / n);
      place(az, rng.range(elFrom, elTo), rng.range(lenFrom, lenTo), rng.range(radFrom, radTo), mixN, 1, droop, 0.008, messy ? rng.range(-messy, messy) : 0);
    }
  };
  if (style === 'spiky') {
    add(cap(0.168, 1.02));
    add(back(0.168, 0.9, 2.2, 0.55));
    layer(13, -1.7, 1.7, 1.02, 1.38, 0.12, 0.145, 0.055, 0.066, 0.35, 0.03, 0.15); // top, sweeping forward
    layer(10, -1.0, 1.0, 0.8, 0.92, 0.07, 0.088, 0.042, 0.05, 0.3, 0.02, 0.28); // messy fringe, above the brows
    for (const s of [-1, 1]) layer(5, s * 1.05, s * 1.85, 0.45, 0.9, 0.08, 0.095, 0.044, 0.05, 0.12, 0.015, 0.04); // sides, ending above the ears
    layer(14, 1.85, Math.PI * 2 - 1.85, -0.15, 1.0, 0.11, 0.13, 0.055, 0.064, 0.28, 0.03, 0.08); // back
    // a few wisps sticking up on the crown
    for (let i = 0; i < 4; i++) place(Math.PI + rng.range(-1.6, 1.6), rng.range(1.2, 1.45), rng.range(0.07, 0.09), rng.range(0.028, 0.036), 1, rng.range(0.3, 0.7), 0.02, 0.01);
  } else if (style === 'bob') {
    add(cap(0.17, 1.02));
    add(back(0.17, 0.8, 2.45, 0.45));
    layer(13, -1.7, 1.7, 1.02, 1.38, 0.12, 0.14, 0.056, 0.064, 0.3, 0.02, 0.06); // top
    layer(10, -1.0, 1.0, 0.82, 0.9, 0.072, 0.08, 0.046, 0.05, 0.3, 0.012, 0); // straight fringe
    for (const s of [-1, 1]) layer(6, s * 1.0, s * 1.9, 0.1, 0.8, 0.17, 0.2, 0.055, 0.064, 0.1, 0.012, 0.02); // to the jaw
    layer(14, 1.9, Math.PI * 2 - 1.9, -0.1, 0.9, 0.17, 0.2, 0.06, 0.068, 0.12, 0.012, 0.03); // back
  }
  return parts.length ? mergeGeometries(parts) : null;
}

/** Headscarf: a hood around the face plus a drape over the shoulders. */
function hijabGeometry() {
  const r = 0.186;
  const open = 0.9; // half-width of the face opening (radians around the head)
  const top = new THREE.SphereGeometry(r, 48, 16, 0, Math.PI * 2, 0, 0.62);
  const sides = new THREE.SphereGeometry(r, 48, 28, Math.PI / 2 + open, Math.PI * 2 - open * 2, 0.6, 2.0);
  const chin = new THREE.SphereGeometry(r, 24, 8, Math.PI / 2 - open, open * 2, 2.18, 0.42);
  for (const g of [top, sides, chin]) g.scale(1.02, 1.0, 1.03);
  return mergeGeometries([top, sides, chin]);
}
function hijabDrape() {
  const pts = [[0.07, 0.03], [0.12, -0.0], [0.17, -0.04], [0.195, -0.075], [0.2, -0.095]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 40);
  g.scale(1, 1, 0.82);
  return g;
}

/* ------------------------------------------------------------------ */
export class ProceduralKid {
  constructor(variantName = 'boy', slot = {}, shadows = true) {
    const V = KID_VARIANTS[variantName] || KID_VARIANTS.boy;
    const rng = createRng(V.seed);
    this.slot = slot;
    this.phase = rng.range(0, 10);
    this.t = 0;
    this.blinkIn = rng.range(1, 4);
    this.blink = 0;
    this.w = { cheer: 0, wave: 0, clap: 0, kneel: 0, hold: 0, lookUp: 0, walk: 0 };
    this.lastPos = null;

    // a touch of emissive keeps shadowed skin warm instead of muddy (fakes subsurface glow)
    const skin = mat(V.skin, { roughness: 0.55, emissive: V.skin, emissiveIntensity: 0.16 });
    const skinDark = mat(new THREE.Color(V.skin).multiplyScalar(0.94).getStyle(), { roughness: 0.55, emissive: V.skin, emissiveIntensity: 0.12 });
    const shirt = mat(V.shirt, { roughness: 0.85 });
    const bottom = mat(V.bottomColor, { roughness: 0.8 });
    const bottomDS = mat(V.bottomColor, { roughness: 0.8, side: THREE.DoubleSide });
    const mesh = (geo, m, pos, parent) => {
      const o = new THREE.Mesh(geo, m);
      if (pos) o.position.set(...pos);
      o.castShadow = shadows;
      parent.add(o);
      return o;
    };

    /* skeleton (plain groups) */
    this.root = new THREE.Group();
    const hips = (this.hips = new THREE.Group());
    hips.position.y = HIPS_Y;
    this.root.add(hips);
    const torso = (this.torso = new THREE.Group());
    hips.add(torso);
    const neck = (this.neck = new THREE.Group());
    neck.position.y = 0.23;
    torso.add(neck);
    const head = (this.head = new THREE.Group());
    head.position.y = 0.17;
    neck.add(head);

    /* ---- torso: T-shirt ---- */
    const shirtPts = [[0.118, -0.015], [0.114, 0.03], [0.122, 0.12], [0.118, 0.18], [0.096, 0.207], [0.05, 0.224]].map(([x, y]) => new THREE.Vector2(x, y));
    const shirtGeo = new THREE.LatheGeometry(shirtPts, 40);
    shirtGeo.scale(1, 1, 0.8);
    mesh(shirtGeo, shirt, null, torso);
    const collar = new THREE.TorusGeometry(0.049, 0.008, 8, 32);
    collar.rotateX(Math.PI / 2);
    collar.scale(1, 1, 0.82);
    mesh(collar, mat(C.collar, { roughness: 0.85 }), [0, 0.222, 0], torso);
    mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.06, 20), skin, [0, 0.03, 0], neck);

    /* ---- head ---- */
    const headGeo = new THREE.SphereGeometry(1, 48, 32);
    headGeo.scale(HEAD.rx, HEAD.ry, HEAD.rz);
    mesh(headGeo, skin, null, head);
    for (const s of [-1, 1]) {
      const ear = new THREE.SphereGeometry(1, 16, 12);
      ear.scale(0.016, 0.026, 0.021);
      mesh(ear, skin, [s * 0.162, -0.012, -0.012], head);
    }
    // eyes: big, glossy, looking forward
    this.eyes = [];
    for (const s of [-1, 1]) {
      const { p } = onHead(s * 0.065, 0.0, -0.011);
      const eye = new THREE.Group();
      eye.position.copy(p);
      head.add(eye);
      const ball = new THREE.Group();
      ball.scale.set(1, 1.12, 0.4);
      eye.add(ball);
      mesh(new THREE.SphereGeometry(0.043, 32, 20), mat(C.sclera, { roughness: 0.25, emissive: '#ffffff', emissiveIntensity: 0.12 }), null, ball);
      // dark lash line along the top of the eye
      const lash = new THREE.TorusGeometry(0.0435, 0.0052, 6, 24, Math.PI * 0.78);
      lash.rotateZ(Math.PI * 0.11);
      lash.scale(1, 1.13, 1);
      mesh(lash, mat(C.pupil, { roughness: 0.6 }), [0, 0.001, 0.003], eye).castShadow = false;
      const iris = new THREE.SphereGeometry(0.0434, 32, 10, 0, Math.PI * 2, 0, 0.8);
      iris.rotateX(Math.PI / 2);
      mesh(iris, mat(C.iris, { roughness: 0.3 }), null, ball);
      const pupil = new THREE.SphereGeometry(0.0438, 24, 6, 0, Math.PI * 2, 0, 0.4);
      pupil.rotateX(Math.PI / 2);
      mesh(pupil, mat(C.pupil, { roughness: 0.3 }), null, ball);
      const glint = mat('#ffffff', { basic: true });
      mesh(new THREE.SphereGeometry(0.0085, 12, 8), glint, [0.012, 0.014, 0.042], ball).castShadow = false;
      mesh(new THREE.SphereGeometry(0.0045, 10, 6), glint, [-0.011, -0.013, 0.043], ball).castShadow = false;
      this.eyes.push(eye);
    }
    // brows, nose, smile, cheeks
    const tubeOnFace = (pts, r, m) => {
      const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => onHead(x, y, 0.003).p));
      return mesh(new THREE.TubeGeometry(curve, 14, r, 6), m, null, head);
    };
    for (const s of [-1, 1]) tubeOnFace([[s * 0.035, 0.056], [s * 0.062, 0.066], [s * 0.088, 0.06]], 0.0065, mat(C.brow, { roughness: 0.7 }));
    const nose = new THREE.SphereGeometry(1, 16, 12);
    nose.scale(0.016, 0.012, 0.012);
    mesh(nose, skinDark, onHead(0, -0.032, 0.002).p.toArray(), head);
    tubeOnFace([[-0.03, -0.072], [-0.012, -0.081], [0.012, -0.081], [0.03, -0.072]], 0.0042, mat(C.lips, { roughness: 0.5 }));
    for (const s of [-1, 1]) {
      const { p, n } = onHead(s * 0.098, -0.045, 0.001);
      const cheek = new THREE.SphereGeometry(1, 20, 12);
      cheek.scale(0.032, 0.022, 0.006);
      const c = mesh(cheek, mat(C.blush, { roughness: 0.6, transparent: true, opacity: 0.42, depthWrite: false }), p.toArray(), head);
      c.quaternion.setFromUnitVectors(v3(0, 0, 1), n);
      c.castShadow = false;
    }
    // hair or headscarf
    if (V.hair === 'hijab') {
      const scarf = mat(V.scarf, { roughness: 0.75, side: THREE.DoubleSide });
      mesh(hijabGeometry(), scarf, null, head);
      mesh(hijabDrape(), scarf, [0, 0.0, 0], neck);
    } else {
      const g = hairGeometry(V.hair, rng);
      if (g) mesh(g, mat(C.hair, { roughness: 0.55 }), null, head);
      if (V.clip) {
        const clip = new RoundedBoxGeometry(0.05, 0.016, 0.014, 2, 0.006);
        const c = mesh(clip, mat(V.clip, { roughness: 0.35, metalness: 0.2 }), [0.1, 0.11, 0.09], head);
        c.rotation.set(-0.5, 0.6, 0.5);
      }
    }

    /* ---- arms ---- */
    const arm = (s) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.122, 0.195, 0);
      torso.add(shoulder);
      mesh(new THREE.SphereGeometry(0.041, 20, 14), shirt, null, shoulder);
      mesh(new THREE.CylinderGeometry(0.041, 0.05, 0.085, 22), shirt, [0, -0.04, 0], shoulder);
      mesh(new THREE.CapsuleGeometry(0.027, 0.06, 6, 14), skin, [0, -0.085, 0], shoulder);
      const elbow = new THREE.Group();
      elbow.position.y = -0.118;
      shoulder.add(elbow);
      mesh(new THREE.CapsuleGeometry(0.026, 0.06, 6, 14), skin, [0, -0.04, 0], elbow);
      const hand = new THREE.Group();
      hand.position.y = -0.098;
      elbow.add(hand);
      const palm = new THREE.SphereGeometry(1, 16, 12);
      palm.scale(0.029, 0.036, 0.024);
      mesh(palm, skin, [0, -0.006, 0], hand);
      return { shoulder, elbow, hand };
    };
    this.armL = arm(1);
    this.armR = arm(-1);
    this.bones = { handR: this.armR.hand };

    /* ---- shorts / skirt and legs ---- */
    if (V.bottom === 'skirt') {
      const pts = [[0.113, 0.0], [0.122, -0.04], [0.15, -0.12], [0.165, -0.15]].map(([x, y]) => new THREE.Vector2(x, y));
      const skirt = new THREE.LatheGeometry(pts, 40);
      skirt.scale(1, 1, 0.85);
      mesh(skirt, bottomDS, null, hips);
    } else {
      const pts = [[0.113, 0.0], [0.12, -0.04], [0.124, -0.075]].map(([x, y]) => new THREE.Vector2(x, y));
      const waist = new THREE.LatheGeometry(pts, 40);
      waist.scale(1, 1, 0.82);
      mesh(waist, bottom, null, hips);
      const seat = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
      seat.scale(0.124, 0.05, 0.102);
      mesh(seat, bottom, [0, -0.075, 0], hips);
    }
    const leg = (s) => {
      const hip = new THREE.Group();
      hip.position.set(s * 0.056, -0.06, 0);
      hips.add(hip);
      if (V.bottom !== 'skirt') {
        mesh(new THREE.CylinderGeometry(0.06, 0.064, 0.09, 22), bottom, [0, -0.045, 0], hip);
        const cuff = new THREE.TorusGeometry(0.063, 0.008, 8, 24);
        cuff.rotateX(Math.PI / 2);
        mesh(cuff, bottom, [0, -0.09, 0], hip);
      }
      mesh(new THREE.CapsuleGeometry(0.03, 0.08, 6, 14), skin, [0, -0.09, 0], hip);
      const knee = new THREE.Group();
      knee.position.y = -0.13;
      hip.add(knee);
      mesh(new THREE.CapsuleGeometry(0.029, 0.08, 6, 14), skin, [0, -0.055, 0], knee);
      const foot = new THREE.Group();
      foot.position.y = -0.125;
      knee.add(foot);
      mesh(new THREE.CylinderGeometry(0.033, 0.034, 0.03, 16), mat(C.sock, { roughness: 0.9 }), [0, -0.01, 0], foot);
      mesh(new RoundedBoxGeometry(0.086, 0.066, 0.15, 4, 0.028), mat(C.shoe, { roughness: 0.55 }), [0, -0.036, 0.022], foot);
      mesh(new RoundedBoxGeometry(0.09, 0.016, 0.155, 2, 0.007), mat(C.sole, { roughness: 0.7 }), [0, -0.066, 0.022], foot);
      return { hip, knee, foot };
    };
    this.legL = leg(1);
    this.legR = leg(-1);
  }

  /** target: weights for cheer, wave, clap, kneel, hold, lookUp (0..1). */
  update(dt, target = {}) {
    this.t += dt;
    const t = this.t + this.phase;
    const W = this.w;
    const k = Math.min(1, dt * 6);
    for (const key of ['cheer', 'wave', 'clap', 'kneel', 'hold', 'lookUp']) W[key] += ((target[key] ?? 0) - W[key]) * k;

    // walking: from how fast the scene is moving this kid around
    const pos = this.root.position;
    if (this.lastPos && dt > 0) {
      const speed = pos.distanceTo(this.lastPos) / dt / Math.max(0.5, this.root.scale.x);
      W.walk += (clamp(speed / 0.5) * (1 - W.kneel) - W.walk) * Math.min(1, dt * 4);
    }
    this.lastPos = (this.lastPos || new THREE.Vector3()).copy(pos);

    // idle (always a little alive)
    const P = {
      hipsY: 0, torsoX: 0.02 * Math.sin(t * 1.3), torsoZ: 0.018 * Math.sin(t * 0.9),
      headX: 0.04 * Math.sin(t * 0.7), headY: 0.14 * Math.sin(t * 0.45), headZ: 0.05 * Math.sin(t * 0.6),
      shLx: 0.05 * Math.sin(t * 1.3), shLz: 0.13, shRx: -0.05 * Math.sin(t * 1.3), shRz: -0.13,
      elLx: -0.15, elLz: 0, elRx: -0.15, elRz: 0,
      lgLx: 0, lgRx: 0, lgLz: 0.02, lgRz: -0.02, knLx: 0, knRx: 0,
    };
    const blend = (pose, w) => {
      if (w < 0.001) return;
      for (const key in pose) P[key] = lerp(P[key], pose[key], w);
    };
    const s = Math.sin(t * 9);
    blend({ lgLx: 0.45 * s, lgRx: -0.45 * s, knLx: 0.4 * Math.max(0, -s), knRx: 0.4 * Math.max(0, s), shLx: -0.35 * s, shRx: 0.35 * s, hipsY: 0.012 * Math.abs(Math.sin(t * 9)) }, W.walk);
    blend({ shRx: -0.75, shRz: -0.12, elRx: -0.55 }, W.hold);
    blend({ shRz: -2.2, shRx: -0.2, elRx: -0.15, elRz: -0.35 + 0.45 * Math.sin(t * 9), headZ: 0.1, headY: 0.15 }, W.wave);
    const c = (Math.sin(t * 13) + 1) / 2;
    blend({ shLx: -1.15, shRx: -1.15, shLz: -0.35 - 0.27 * c, shRz: 0.35 + 0.27 * c, elLx: -0.45, elRx: -0.45, headX: 0.05 }, W.clap);
    const pat = 0.15 * Math.sin(t * 5);
    blend({ hipsY: -0.155, torsoX: 0.45, headX: 0.28, lgLx: -1.5, knLx: 1.5, lgRx: -0.15, knRx: 1.55, shLx: -0.95 + pat, shRx: -0.95 - pat, shLz: -0.05, shRz: 0.05, elLx: -0.35, elRx: -0.35 }, W.kneel);
    blend({ shLz: 2.6, shRz: -2.6, elLx: -0.3, elRx: -0.3, headX: -0.18, hipsY: 0.05 * Math.abs(Math.sin(t * 6.5)) }, W.cheer);
    blend({ headX: -0.55, headY: 0 }, W.lookUp);

    this.hips.position.y = HIPS_Y + P.hipsY;
    this.torso.rotation.set(P.torsoX, 0, P.torsoZ);
    this.neck.rotation.set(P.headX, P.headY, P.headZ);
    this.armL.shoulder.rotation.set(P.shLx, 0, P.shLz);
    this.armR.shoulder.rotation.set(P.shRx, 0, P.shRz);
    this.armL.elbow.rotation.set(P.elLx, 0, P.elLz);
    this.armR.elbow.rotation.set(P.elRx, 0, P.elRz);
    this.legL.hip.rotation.set(P.lgLx, 0, P.lgLz);
    this.legR.hip.rotation.set(P.lgRx, 0, P.lgRz);
    this.legL.knee.rotation.x = P.knLx;
    this.legR.knee.rotation.x = P.knRx;
    // keep the feet flat on the ground
    this.legL.foot.rotation.x = -(P.lgLx + P.knLx) * (1 - W.kneel * 0.4);
    this.legR.foot.rotation.x = -(P.lgRx + P.knRx) * (1 - W.kneel);

    // blink now and then
    this.blinkIn -= dt;
    if (this.blinkIn < 0) {
      this.blink = 0.14;
      this.blinkIn = 2 + (Math.sin(t * 3.7) + 1) * 1.8;
    }
    this.blink = Math.max(0, this.blink - dt);
    const lid = this.blink > 0 ? 0.12 : 1;
    for (const e of this.eyes) e.scale.y = lid;
  }
}
