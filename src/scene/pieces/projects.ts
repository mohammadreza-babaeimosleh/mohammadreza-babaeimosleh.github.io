import * as THREE from "three";
import { COLORS, damp, seeded, standard, type Piece } from "../shared";

const ACCENT = new THREE.Color(COLORS.accent);

/** Scales a piece authored for a 540 x 220 window to whatever it was given. */
function fitWindow(object: THREE.Object3D, w: number, h: number) {
  return Math.min(w / 540, h / 220) * (object.userData.zoom ?? 1);
}

// ---------------------------------------------------------------------------
// PropertyGPT: a scan sweeps a city and the matching buildings stay lit.

export function createCity(): Piece {
  const object = new THREE.Group();
  const tilt = new THREE.Group();
  const ground = new THREE.Group();
  tilt.add(ground);
  object.add(tilt);

  const cols = 17;
  const rows = 8;
  const cell = 30;
  const random = seeded(11);
  const count = cols * rows;
  const seeds = new Float32Array(count);
  const matches = new Float32Array(count);
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.translate(0, 0, 0.5);

  const uScan = { value: 0 };
  const span = cols * cell + 120;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uScan,
      uSpan: { value: span },
      uAccent: { value: ACCENT },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aMatch;
      varying vec3 vSize;
      varying vec3 vLocal;
      varying vec3 vFace;
      varying vec3 vNormalView;
      varying float vSeed;
      varying float vMatch;
      varying float vX;
      void main() {
        vSize = vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2]));
        vLocal = (position + vec3(0.5, 0.5, 0.0)) * vSize;
        vFace = normal;
        vNormalView = normalize(normalMatrix * normal);
        vSeed = aSeed;
        vMatch = aMatch;
        vec4 placed = instanceMatrix * vec4(position, 1.0);
        vX = instanceMatrix[3].x;
        gl_Position = projectionMatrix * modelViewMatrix * placed;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uScan;
      uniform float uSpan;
      uniform vec3 uAccent;
      varying vec3 vSize;
      varying vec3 vLocal;
      varying vec3 vFace;
      varying vec3 vNormalView;
      varying float vSeed;
      varying float vMatch;
      varying float vX;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      void main() {
        float light = 0.35 + 0.65 * max(dot(vNormalView, normalize(vec3(-0.5, 0.8, 0.6))), 0.0);
        // Time since the scan passed this building, 0 to 1.
        float since = mod(uScan - vX, uSpan) / uSpan;
        float sweep = exp(-since * 26.0);
        float held = vMatch * (1.0 - smoothstep(0.55, 0.95, since));

        vec3 color = vec3(0.028, 0.031, 0.037) * light * 1.5;
        if (abs(vFace.z) < 0.5) {
          vec2 wall = vec2(abs(vFace.x) > 0.5 ? vLocal.y : vLocal.x, vLocal.z);
          vec2 grid = floor(wall / vec2(5.5, 7.0));
          vec2 pane = fract(wall / vec2(5.5, 7.0));
          float window = step(0.25, pane.x) * step(pane.x, 0.75) * step(0.3, pane.y) * step(pane.y, 0.75);
          float on = step(0.6, hash(grid + vSeed * 37.0 + vFace.xy));
          color += window * on * mix(vec3(0.16, 0.15, 0.12), uAccent * 0.9, held);
        }
        color += uAccent * (held * 0.22 * light + sweep * 0.5);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const buildings = new THREE.InstancedMesh(geometry, material, count);
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const identity = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const c = (i % cols) - (cols - 1) / 2;
    const r = Math.floor(i / cols) - (rows - 1) / 2;
    const centre = Math.exp(-(c * c) / 26 - (r * r) / 9);
    const height = 10 + random() * 26 + centre * (30 + random() * 72);
    const foot = 17 + random() * 7;
    matrix.compose(
      at.set(c * cell, r * cell, 0),
      identity,
      size.set(foot, foot, height),
    );
    buildings.setMatrixAt(i, matrix);
    seeds[i] = random();
    matches[i] = random() > 0.8 ? 1 : 0;
  }
  geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
  geometry.setAttribute(
    "aMatch",
    new THREE.InstancedBufferAttribute(matches, 1),
  );

  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(cols * cell + 16, rows * cell + 16, 5),
    standard("#141519", { roughness: 0.7 }),
  );
  slab.position.z = -2.5;

  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uAccent: { value: ACCENT } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uAccent;
        varying vec2 vUv;
        void main() {
          gl_FragColor = vec4(uAccent * pow(1.0 - vUv.y, 1.6) * 0.5, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  beam.scale.set(rows * cell + 30, 84, 1);
  beam.rotation.set(Math.PI / 2, Math.PI / 2, 0, "YXZ");
  beam.position.z = 42;
  ground.add(slab, buildings, beam);

  return {
    object,
    place(rect) {
      object.position.set(rect.x, -rect.y - rect.h * 0.15, 40);
      object.scale.setScalar(fitWindow(object, rect.w, rect.h) * 0.88);
      tilt.rotation.x = -1.08;
    },
    update({ time, pointer }) {
      const progress = (time * 92) % span;
      uScan.value = progress - span / 2;
      beam.position.x = uScan.value;
      beam.visible = Math.abs(uScan.value) < (cols * cell) / 2 + 12;
      ground.rotation.z =
        -0.22 + Math.sin(time * 0.16) * 0.14 + pointer.x * 0.1;
    },
  };
}

// ---------------------------------------------------------------------------
// BeforeAI: garments from a rail are fitted onto a mannequin, one after another.

const GARMENT_COLORS = [COLORS.accent, "#60a5fa", "#fb923c"];

function shirtShape() {
  const shape = new THREE.Shape();
  shape.moveTo(-12, 40);
  shape.lineTo(-34, 30);
  shape.lineTo(-27, 14);
  shape.lineTo(-17, 19);
  shape.lineTo(-18, -32);
  shape.lineTo(18, -32);
  shape.lineTo(17, 19);
  shape.lineTo(27, 14);
  shape.lineTo(34, 30);
  shape.lineTo(12, 40);
  shape.quadraticCurveTo(0, 30, -12, 40);
  return shape;
}

export function createTryOn(): Piece {
  const object = new THREE.Group();

  // Mannequin: lathe profile flattened front to back.
  const profile = [
    [3, 62],
    [8, 60],
    [9, 52],
    [9, 48],
    [22, 43],
    [29, 36],
    [29, 24],
    [26, 8],
    [21, -8],
    [23, -20],
    [28, -34],
    [28, -44],
    [20, -50],
    [0.01, -52],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const figure = new THREE.Group();
  const form = new THREE.Mesh(
    new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(50), 40),
    standard("#34363d", { roughness: 0.55, metalness: 0.2 }),
  );
  form.scale.z = 0.66;
  const metal = standard("#a6a8b0", { roughness: 0.25, metalness: 0.95 });
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 1.6, 46, 12),
    metal,
  );
  pole.position.y = -74;
  const foot = new THREE.Mesh(
    new THREE.CylinderGeometry(25, 27, 3, 40),
    standard("#1c1d22"),
  );
  foot.position.y = -97;

  // The garment: a slightly larger shell that is revealed from the top down.
  const garmentUniforms = {
    uCut: { value: 0 },
    uColor: { value: new THREE.Color(GARMENT_COLORS[0]) },
  };
  const garmentMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: garmentUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vPlace;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vPlace = position;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uCut;
      uniform vec3 uColor;
      varying vec3 vNormalView;
      varying vec3 vPlace;
      varying vec2 vUv;
      void main() {
        if (vPlace.y < uCut) discard;
        vec3 n = normalize(vNormalView) * (gl_FrontFacing ? 1.0 : -1.0);
        float light = 0.22 + 0.78 * max(dot(n, normalize(vec3(-0.5, 0.6, 0.75))), 0.0);
        float rim = pow(1.0 - abs(n.z), 3.0);
        float weave = 0.93 + 0.07 * sin(vUv.x * 420.0) * sin(vPlace.y * 2.6);
        float edge = 1.0 - smoothstep(0.0, 5.0, vPlace.y - uCut);
        vec3 color = uColor * (light * 0.62 * weave + rim * 0.35);
        color = mix(color, mix(uColor, vec3(1.0), 0.65), edge);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const torso = [
    [13, 47.5],
    [24, 44],
    [32, 37],
    [32, 24],
    [29.5, 8],
    [26, -8],
    [29, -22],
    [33, -36],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const shell = new THREE.Mesh(
    new THREE.LatheGeometry(new THREE.SplineCurve(torso).getPoints(40), 48),
    garmentMaterial,
  );
  shell.scale.z = 0.7;
  const sleeveGeometry = new THREE.CylinderGeometry(9.5, 13, 27, 28, 8, true);
  const sleeves = [-1, 1].map((side) => {
    const geometry = sleeveGeometry.clone();
    // Baked into the geometry so the reveal cuts every part at one height.
    geometry.rotateZ(side * 0.78);
    geometry.translate(side * 34, 27, 0);
    const mesh = new THREE.Mesh(geometry, garmentMaterial);
    mesh.scale.z = 0.8;
    return mesh;
  });

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(52, 0.9, 8, 90),
    new THREE.MeshBasicMaterial({ color: COLORS.accent }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.scale.y = 0.8;
  figure.add(form, pole, foot, shell, ...sleeves);

  const stage = new THREE.Group();
  stage.add(figure, halo);
  stage.position.set(92, 4, 0);
  stage.rotation.x = 0.2;

  // Clothes rail with the garments that are waiting.
  const rail = new THREE.Group();
  const bar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 1.7, 190, 12),
    metal,
  );
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 58;
  rail.add(bar);
  for (const x of [-95, 95]) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 150, 12),
      metal,
    );
    post.position.set(x, -17, 0);
    const base = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 54), metal);
    base.position.set(x, -92, 0);
    rail.add(post, base);
  }
  const shirtGeometry = new THREE.ExtrudeGeometry(shirtShape(), {
    depth: 7,
    bevelEnabled: true,
    bevelSize: 2,
    bevelThickness: 2,
    bevelSegments: 3,
    curveSegments: 10,
  });
  shirtGeometry.translate(0, -44, -3.5);
  const shirts = GARMENT_COLORS.map((color, i) => {
    const pivot = new THREE.Group();
    const material = standard(color, { roughness: 0.8, metalness: 0 });
    const hook = new THREE.Mesh(
      new THREE.TorusGeometry(5, 0.9, 6, 20, Math.PI * 1.4),
      metal,
    );
    hook.position.y = 1;
    pivot.add(new THREE.Mesh(shirtGeometry, material), hook);
    pivot.position.set((i - 1) * 60, 56, 0);
    rail.add(pivot);
    return { pivot, material, light: 1 };
  });
  rail.position.set(-118, 4, 0);
  rail.rotation.set(0.12, 0.42, 0);
  object.add(stage, rail);

  const PERIOD = 5.4;
  return {
    object,
    place(rect) {
      object.position.set(rect.x, -rect.y, 60);
      object.scale.setScalar(fitWindow(object, rect.w, rect.h));
    },
    update({ time, delta, pointer, still }) {
      const beat = still ? 0.6 : (time / PERIOD) % 1;
      const index = Math.floor(time / PERIOD) % GARMENT_COLORS.length;
      garmentUniforms.uColor.value.set(GARMENT_COLORS[index]);

      // Dress, hold, undress.
      const on = THREE.MathUtils.smoothstep(beat, 0.05, 0.4);
      const off = THREE.MathUtils.smoothstep(beat, 0.86, 1);
      const cut = THREE.MathUtils.lerp(50, -38, on * (1 - off));
      garmentUniforms.uCut.value = cut;
      halo.position.y = cut;
      const moving = (on > 0 && on < 1) || off > 0;
      halo.scale.x = damp(halo.scale.x, moving ? 1 : 0.001, 8, delta);
      halo.scale.y = halo.scale.x * 0.8;

      figure.rotation.y = time * 0.55 + pointer.x * 0.5;
      shirts.forEach((shirt, i) => {
        const taken = i === index && !still;
        shirt.light = damp(shirt.light, taken ? 0.12 : 1, 5, delta);
        shirt.material.color.set(GARMENT_COLORS[i]).multiplyScalar(shirt.light);
        shirt.pivot.rotation.y =
          0.18 + Math.sin(time * 1.1 + i * 1.7) * 0.16 - pointer.x * 0.2;
        shirt.pivot.rotation.z = Math.sin(time * 1.4 + i) * 0.03;
      });
    },
  };
}

// ---------------------------------------------------------------------------
// WearGait-PD: a walking figure trailed by the signal each joint produces.

/** Simplified gait cycle: joint angles for a leg at phase `p`. */
function gait(p: number) {
  return {
    hip: 0.44 * Math.sin(p) + 0.08,
    knee: 0.12 + 0.95 * Math.pow(Math.max(0, Math.cos(p + 0.35)), 1.6),
    ankle: 0.16 * Math.sin(p - 1.1),
  };
}

export function createGait(): Piece {
  const object = new THREE.Group();
  const walker = new THREE.Group();
  object.add(walker);

  const skin = standard("#4a4d56", { roughness: 0.5, metalness: 0.35 });
  const far = standard("#2c2e34", { roughness: 0.6, metalness: 0.3 });
  const node = new THREE.MeshBasicMaterial({ color: COLORS.accent });
  const limb = (length: number, radius: number, material: THREE.Material) => {
    const geometry = new THREE.CapsuleGeometry(radius, length, 6, 14);
    geometry.translate(0, -length / 2, 0);
    return new THREE.Mesh(geometry, material);
  };
  const joint = (size: number) =>
    new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), node);

  const torso = limb(44, 11, skin);
  torso.scale.set(0.85, 1, 1.15);
  torso.position.y = 64;
  torso.rotation.z = -0.05;
  const head = new THREE.Mesh(new THREE.SphereGeometry(11, 24, 18), skin);
  head.position.set(5, 93, 0);
  const sensor = joint(4.2);
  sensor.position.set(-3, 22, 14);
  walker.add(torso, head, sensor);

  const legs = [0, 1].map((side) => {
    const material = side ? far : skin;
    const hip = new THREE.Group();
    hip.position.set(0, 12, side ? -9 : 9);
    const knee = new THREE.Group();
    knee.position.y = -46;
    const ankle = new THREE.Group();
    ankle.position.y = -44;
    const shoe = new THREE.Mesh(
      new THREE.CapsuleGeometry(4.6, 16, 6, 12),
      material,
    );
    shoe.rotation.z = Math.PI / 2;
    shoe.position.set(7, -3, 0);
    hip.add(limb(46, 7.6, material), joint(side ? 3.4 : 4.6), knee);
    knee.add(limb(44, 5.8, material), joint(side ? 3.4 : 4.6), ankle);
    ankle.add(shoe, joint(side ? 3 : 4.2));
    walker.add(hip);
    return { hip, knee, ankle };
  });
  const arms = [0, 1].map((side) => {
    const material = side ? far : skin;
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 62, side ? -15 : 15);
    const elbow = new THREE.Group();
    elbow.position.y = -27;
    shoulder.add(limb(27, 4.6, material), elbow);
    elbow.add(limb(25, 3.8, material));
    walker.add(shoulder);
    return { shoulder, elbow };
  });

  // Three channels stream away behind the walker: hip, knee and ankle angle.
  const samples = 110;
  const channels = [
    { y: 40, gain: 34, key: "hip" as const, color: ACCENT.clone() },
    {
      y: -14,
      gain: 26,
      key: "knee" as const,
      color: new THREE.Color("#f4f4f2"),
    },
    {
      y: -62,
      gain: 70,
      key: "ankle" as const,
      color: ACCENT.clone().multiplyScalar(0.45),
    },
  ];
  const beads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshBasicMaterial(),
    samples * channels.length,
  );
  beads.frustumCulled = false;
  const tint = new THREE.Color();
  channels.forEach((channel, c) => {
    for (let i = 0; i < samples; i++) {
      const fade = Math.pow(1 - i / samples, 0.8);
      beads.setColorAt(
        c * samples + i,
        tint.copy(channel.color).multiplyScalar(0.06 + fade * 0.94),
      );
    }
  });
  object.add(beads);

  // Treadmill.
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(170, 4, 62),
    standard("#17181c", { roughness: 0.7 }),
  );
  deck.position.y = -92;
  const slats = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.4, 0.8, 58),
    new THREE.MeshBasicMaterial({ color: "#2f5a4b" }),
    9,
  );
  slats.position.y = -89.6;
  walker.add(deck, slats);
  walker.position.set(128, 2, 0);

  const matrix = new THREE.Matrix4();
  const SPEED = 4.6;
  return {
    object,
    place(rect) {
      object.position.set(rect.x, -rect.y, 70);
      object.scale.setScalar(fitWindow(object, rect.w, rect.h));
    },
    update({ time, pointer }) {
      const phase = time * SPEED;
      object.rotation.set(
        0.1 - pointer.y * 0.05,
        -0.3 + pointer.x * 0.16 + Math.sin(time * 0.25) * 0.08,
        0,
      );
      legs.forEach((leg, side) => {
        const angles = gait(phase + side * Math.PI);
        leg.hip.rotation.z = angles.hip;
        leg.knee.rotation.z = -angles.knee;
        leg.ankle.rotation.z = angles.ankle + (angles.knee - angles.hip) * 0.5;
      });
      arms.forEach((arm, side) => {
        const swing = Math.sin(phase + (1 - side) * Math.PI);
        arm.shoulder.rotation.z = swing * 0.42;
        arm.elbow.rotation.z = 0.42 + swing * 0.18;
      });
      walker.position.y = 2 + Math.abs(Math.cos(phase)) * 2.5;
      deck.position.y = -92 - (walker.position.y - 2);
      slats.position.y = deck.position.y + 2.4;
      for (let i = 0; i < 9; i++) {
        const x = ((((i * 19 - time * 60) % 171) + 171) % 171) - 85.5;
        slats.setMatrixAt(i, matrix.makeTranslation(x, 0, 0));
      }
      slats.instanceMatrix.needsUpdate = true;

      channels.forEach((channel, c) => {
        for (let i = 0; i < samples; i++) {
          const angles = gait(phase - i * 0.135);
          const size = 1.5 - (i / samples) * 0.6;
          matrix.makeScale(size, size, size);
          matrix.setPosition(
            100 - i * 3.5,
            channel.y + angles[channel.key] * channel.gain,
            9,
          );
          beads.setMatrixAt(c * samples + i, matrix);
        }
      });
      beads.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------------------
// IoT malware: a binary as a block of bytes, convolved through three stages.

const FLAGGED = new Set(["3-5", "4-5", "4-4", "8-2", "9-2", "9-3", "10-6"]);

export function createBytes(): Piece {
  const object = new THREE.Group();
  const stages = [
    { cols: 13, rows: 8, pitch: 19, x: -128, z: 0 },
    { cols: 6, rows: 4, pitch: 19, x: 76, z: 10 },
    { cols: 3, rows: 2, pitch: 19, x: 178, z: 20 },
  ];
  const total = stages.reduce((sum, s) => sum + s.cols * s.rows, 0);
  const cubes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    standard("#ffffff", { roughness: 0.5, metalness: 0.25 }),
    total,
  );
  cubes.frustumCulled = false;
  const random = seeded(5);
  const cells = stages.flatMap((stage, s) =>
    Array.from({ length: stage.cols * stage.rows }, (_, i) => {
      const c = i % stage.cols;
      const r = Math.floor(i / stage.cols);
      return {
        stage: s,
        c,
        r,
        x: stage.x + (c - (stage.cols - 1) / 2) * stage.pitch,
        y: ((stage.rows - 1) / 2 - r) * stage.pitch,
        z: stage.z,
        value: random(),
        flagged: s === 0 && FLAGGED.has(`${c}-${r}`),
        heat: 0,
      };
    }),
  );
  object.add(cubes);

  const verdict = new THREE.Mesh(
    new THREE.SphereGeometry(13, 32, 24),
    new THREE.MeshBasicMaterial({ color: COLORS.accent }),
  );
  verdict.position.set(238, 0, 30);
  object.add(verdict);

  // Kernel: a lit frame over 3 x 3 bytes, with rays to the cell it feeds.
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(58, 58, 34)),
    new THREE.LineBasicMaterial({ color: COLORS.accent }),
  );
  const rays = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(24), 3),
    ),
    new THREE.LineBasicMaterial({
      color: COLORS.accent,
      transparent: true,
      opacity: 0.45,
    }),
  );
  rays.frustumCulled = false;
  object.add(frame, rays);

  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const identity = new THREE.Quaternion();
  const color = new THREE.Color();
  const steps: [number, number][] = [];
  for (let r = 1; r < 7; r += 2) {
    const line: [number, number][] = [];
    for (let c = 1; c < 12; c++) line.push([c, r]);
    steps.push(...(r % 4 === 1 ? line : line.reverse()));
  }

  return {
    object,
    place(rect) {
      object.position.set(rect.x - rect.w * 0.015, -rect.y, 50);
      object.scale.setScalar(fitWindow(object, rect.w, rect.h) * 0.86);
    },
    update({ time, delta, pointer, still }) {
      object.rotation.set(
        -0.3 - pointer.y * 0.08,
        0.42 + pointer.x * 0.18 + Math.sin(time * 0.3) * 0.06,
        0.06,
      );
      const cursor = still ? 14 : (time * 6) % steps.length;
      const step = Math.floor(cursor);
      const [kc, kr] = steps[step];
      const [nc, nr] = steps[Math.min(step + 1, steps.length - 1)];
      const ease = THREE.MathUtils.smoothstep(cursor - step, 0.45, 1);
      const first = stages[0];
      const kx =
        first.x +
        (THREE.MathUtils.lerp(kc, nc, ease) - (first.cols - 1) / 2) *
          first.pitch;
      const ky =
        ((first.rows - 1) / 2 - THREE.MathUtils.lerp(kr, nr, ease)) *
        first.pitch;
      frame.position.set(kx, ky, 8);

      // Where this patch lands in the next two stages.
      const tc = Math.round(((kc - 1) / 10) * 5);
      const tr = Math.round(((kr - 1) / 5) * 3);
      const uc = Math.round((tc / 5) * 2);
      const ur = Math.round(tr / 3);
      let target = cells[0];

      cells.forEach((cell, i) => {
        let goal = 0;
        if (cell.stage === 0) {
          const under =
            Math.abs(cell.c - kc) <= 1 && Math.abs(cell.r - kr) <= 1;
          goal = under ? (cell.flagged ? 1 : 0.3) : cell.flagged ? 0.45 : 0;
        } else if (cell.stage === 1 && cell.c === tc && cell.r === tr) {
          goal = 1;
          target = cell;
        } else if (cell.stage === 2 && cell.c === uc && cell.r === ur) {
          goal = 0.9;
        }
        cell.heat = damp(cell.heat, goal, goal > cell.heat ? 14 : 2.4, delta);
        const depth = 8 + cell.value * 12 + cell.heat * 20;
        matrix.compose(
          at.set(cell.x, cell.y, cell.z + depth / 2),
          identity,
          size.set(15, 15, depth),
        );
        cubes.setMatrixAt(i, matrix);
        color
          .setScalar(0.035 + cell.value * 0.15)
          .lerp(ACCENT, Math.min(cell.heat, 1));
        cubes.setColorAt(i, color);
      });
      cubes.instanceMatrix.needsUpdate = true;
      if (cubes.instanceColor) cubes.instanceColor.needsUpdate = true;

      const position = rays.geometry.getAttribute("position");
      [
        [-29, 29],
        [29, 29],
        [29, -29],
        [-29, -29],
      ].forEach(([dx, dy], i) => {
        position.setXYZ(i * 2, kx + dx, ky + dy, 25);
        position.setXYZ(
          i * 2 + 1,
          target.x + Math.sign(dx) * 7,
          target.y + Math.sign(dy) * 7,
          target.z + 34,
        );
      });
      position.needsUpdate = true;
      verdict.scale.setScalar(0.85 + Math.sin(time * 3) * 0.12);
    },
  };
}
