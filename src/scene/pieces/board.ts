import * as THREE from "three";
import {
  chamfer,
  type ChargeMap,
  type PageLayout,
  type Point,
} from "../layout";
import { COLORS, seeded, shared, standard, WORLD_VERTEX } from "../shared";

type RibbonData = {
  position: number[];
  side: number[];
  dist: number[];
  seed: number[];
  index: number[];
};

const emptyRibbon = (): RibbonData => ({
  position: [],
  side: [],
  dist: [],
  seed: [],
  index: [],
});

/** Appends a flat mitred strip that follows `points`. */
function pushRibbon(
  data: RibbonData,
  points: Point[],
  halfWidth: number,
  seed = 0,
) {
  const base = data.side.length;
  let travelled = 0;
  points.forEach(([x, y], i) => {
    const prev = points[Math.max(i - 1, 0)];
    const next = points[Math.min(i + 1, points.length - 1)];
    const inX = x - prev[0];
    const inY = y - prev[1];
    const outX = next[0] - x;
    const outY = next[1] - y;
    const inLength = Math.hypot(inX, inY);
    const outLength = Math.hypot(outX, outY);
    travelled += inLength;

    const tx = inX / (inLength || 1) + outX / (outLength || 1);
    const ty = inY / (inLength || 1) + outY / (outLength || 1);
    const tangent = Math.hypot(tx, ty) || 1;
    const nx = -ty / tangent;
    const ny = tx / tangent;
    const refX = outLength ? outX / outLength : inX / (inLength || 1);
    const refY = outLength ? outY / outLength : inY / (inLength || 1);
    const miter = Math.min(1 / Math.max(nx * -refY + ny * refX, 0.4), 2);

    for (const side of [-1, 1]) {
      data.position.push(
        x + nx * halfWidth * miter * side,
        -(y + ny * halfWidth * miter * side),
        0,
      );
      data.side.push(side);
      data.dist.push(travelled);
      data.seed.push(seed);
    }
    if (i > 0) {
      const a = base + (i - 1) * 2;
      data.index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
}

function setRibbon(geometry: THREE.BufferGeometry, data: RibbonData) {
  const attribute = (values: number[], size: number) =>
    new THREE.Float32BufferAttribute(values, size);
  geometry.setAttribute("position", attribute(data.position, 3));
  geometry.setAttribute("aSide", attribute(data.side, 1));
  geometry.setAttribute("aDist", attribute(data.dist, 1));
  geometry.setAttribute("aSeed", attribute(data.seed, 1));
  geometry.setIndex(data.index);
}

const RIBBON_VERTEX = /* glsl */ `
  attribute float aSide;
  attribute float aDist;
  attribute float aSeed;
  varying float vSide;
  varying float vDist;
  varying float vSeed;
  varying vec2 vPage;
  void main() {
    vSide = aSide;
    vDist = aDist;
    vSeed = aSeed;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPage = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const TRACE_HALF_WIDTH = 16;

/** The surface everything sits on: dot grid, traces, components, journey line. */
export function createBoard() {
  const group = new THREE.Group();
  const accent = new THREE.Color(COLORS.accent);

  // --- Dot grid, drawn only where the camera is looking
  const gridMaterial = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      ...shared,
      uBackground: { value: new THREE.Color(COLORS.background) },
      uAccent: { value: accent },
    },
    vertexShader: WORLD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform float uPower;
      uniform vec2 uHead;
      uniform vec2 uPointer;
      uniform vec3 uBackground;
      uniform vec3 uAccent;
      varying vec3 vWorld;
      void main() {
        vec2 cell = mod(vWorld.xy + 22.0, 44.0) - 22.0;
        float dot_ = 1.0 - smoothstep(0.7, 1.7, length(cell));
        float lines = 1.0 - smoothstep(0.3, 1.1, min(abs(cell.x), abs(cell.y)));

        float pointer = exp(-pow(distance(vWorld.xy, uPointer) / 150.0, 2.0));
        float head = exp(-pow(distance(vWorld.xy, uHead) / 260.0, 2.0));
        float wave = uPower * exp(
          -pow((distance(vWorld.xy, uHead) - uPower * 1500.0) / 160.0, 2.0)
        );

        vec3 color = uBackground;
        color += uAccent * (pointer * 0.022 + head * 0.05 + wave * 0.05);
        color += vec3(0.028) * dot_;
        color += uAccent * dot_ * (pointer * 0.7 + head * 0.6 + wave + uPower * 0.04);
        color += uAccent * lines * (pointer * 0.1 + wave * 0.12);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), gridMaterial);
  grid.renderOrder = -10;
  grid.frustumCulled = false;
  group.add(grid);

  // --- Background traces: dim until the light passes or the board powers up
  const dimGeometry = new THREE.BufferGeometry();
  const dim = new THREE.Mesh(
    dimGeometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        ...shared,
        uLine: { value: new THREE.Color(COLORS.line) },
        uAccent: { value: accent },
      },
      vertexShader: RIBBON_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uPower;
        uniform vec2 uHead;
        uniform vec3 uLine;
        uniform vec3 uAccent;
        varying float vDist;
        varying float vSeed;
        varying vec2 vPage;
        void main() {
          float speed = 0.1 + fract(vSeed * 7.31) * 0.12;
          float run = fract(vDist / 900.0 - uTime * speed + vSeed);
          float pulse = smoothstep(0.9, 1.0, run);
          float near = exp(-pow(distance(vPage, uHead) / 340.0, 2.0));
          float lit = clamp(pulse * 0.75 + near * 0.5 + uPower * 0.45, 0.0, 1.0);
          gl_FragColor = vec4(mix(uLine * 1.1, uAccent, lit), 0.5 + lit * 0.5);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  dim.renderOrder = -9;
  dim.frustumCulled = false;
  group.add(dim);

  // --- Journey line
  const traceGeometry = new THREE.BufferGeometry();
  const uCharge = { value: 0 };
  const trace = new THREE.Mesh(
    traceGeometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        ...shared,
        uCharge,
        uLine: { value: new THREE.Color(COLORS.line) },
        uAccent: { value: accent },
      },
      vertexShader: RIBBON_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uCharge;
        uniform vec3 uLine;
        uniform vec3 uAccent;
        varying float vSide;
        varying float vDist;
        void main() {
          float off = abs(vSide) * ${TRACE_HALF_WIDTH.toFixed(1)};
          float core = 1.0 - smoothstep(1.1, 2.1, off);
          float glow = pow(max(1.0 - off / ${TRACE_HALF_WIDTH.toFixed(1)}, 0.0), 2.6);
          float behind = uCharge - vDist;
          float charged = smoothstep(-2.0, 2.0, behind);
          float head = charged * exp(-max(behind, 0.0) / 90.0);
          float pulse = smoothstep(0.86, 1.0, fract((vDist - uTime * 420.0) / 760.0));

          vec3 color = uLine * core * (1.0 - charged);
          color += uAccent * charged * (core * (0.75 + pulse) + glow * (0.1 + pulse * 0.36));
          color += mix(uAccent, vec3(1.0), 0.6) * head * (core * 1.4 + glow * 0.9);
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  trace.position.z = 1;
  trace.renderOrder = -8;
  trace.frustumCulled = false;
  group.add(trace);

  // --- Components standing off the board
  const MAX = 260;
  const canGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
  canGeometry.rotateX(Math.PI / 2);
  canGeometry.translate(0, 0, 0.5);
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  boxGeometry.translate(0, 0, 0.5);

  const cans = new THREE.InstancedMesh(
    canGeometry,
    standard("#17181c", { roughness: 0.35 }),
    MAX,
  );
  const caps = new THREE.InstancedMesh(
    canGeometry,
    standard("#b9bcc4", { roughness: 0.25, metalness: 0.95 }),
    MAX,
  );
  const boxes = new THREE.InstancedMesh(
    boxGeometry,
    standard("#131418", { roughness: 0.6, metalness: 0.2 }),
    MAX,
  );
  const legs = new THREE.InstancedMesh(
    boxGeometry,
    standard("#8d8f97", { roughness: 0.3, metalness: 0.9 }),
    MAX * 6,
  );
  const leds = new THREE.InstancedMesh(
    boxGeometry,
    new THREE.MeshBasicMaterial({ color: COLORS.accent }),
    MAX,
  );
  const instanced = [cans, caps, boxes, legs, leds];
  instanced.forEach((mesh) => {
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
  });

  const matrix = new THREE.Matrix4();
  const identity = new THREE.Quaternion();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  function put(
    mesh: THREE.InstancedMesh,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    matrix.compose(at.set(x, -y, z), identity, size.set(w, h, d));
    mesh.setMatrixAt(mesh.count++, matrix);
  }

  function component(x: number, y: number, scale: number, pick: number) {
    if (pick < 0.45) {
      const r = (18 + pick * 30) * scale;
      const height = (34 + pick * 110) * scale;
      put(cans, x, y, 0, r, r, height);
      put(caps, x, y, height, r * 0.86, r * 0.86, 1.5);
    } else if (pick < 0.85) {
      const w = (30 + (pick - 0.45) * 60) * scale;
      const h = (22 + (pick - 0.45) * 70) * scale;
      put(boxes, x, y, 2, w, h, 9 * scale);
      for (let i = 0; i < 3; i++) {
        const lx = x + (i - 1) * w * 0.3;
        put(legs, lx, y - h / 2 - 2, 0, 3 * scale, 8 * scale, 4);
        put(legs, lx, y + h / 2 + 2, 0, 3 * scale, 8 * scale, 4);
      }
    } else {
      put(boxes, x, y, 0, 12 * scale, 18 * scale, 5);
      put(leds, x, y, 5, 6 * scale, 8 * scale, 2);
    }
  }

  function layout(page: PageLayout, path: Point[]) {
    const traceData = emptyRibbon();
    pushRibbon(traceData, path, TRACE_HALF_WIDTH);
    setRibbon(traceGeometry, traceData);

    const data = emptyRibbon();
    const random = seeded(7);
    const addTrace = (points: Point[], cut = 14) =>
      pushRibbon(data, chamfer(points, cut), 0.75, random());

    // Parallel buses down both gutters.
    const { gutters } = page;
    const lanes = gutters.room > 120 ? 5 : gutters.room > 70 ? 3 : 0;
    for (const side of [0, 1]) {
      for (let lane = 0; lane < lanes; lane++) {
        const inset = 14 + lane * 9;
        let x = side ? page.width - inset : inset;
        let y = 0;
        const points: Point[] = [[x, y]];
        while (y < page.height) {
          y += 260 + random() * 420;
          const shift = (random() - 0.5) * Math.min(gutters.room * 0.5, 80);
          const base = side ? page.width - inset : inset;
          points.push([x, y]);
          x = base + (side ? -Math.abs(shift) : Math.abs(shift));
          points.push([x, y]);
        }
        points[points.length - 1][1] = page.height;
        addTrace(points);
      }
    }
    setRibbon(dimGeometry, data);

    // Components: along the gutters and in the empty bands between sections.
    instanced.forEach((mesh) => (mesh.count = 0));
    const place = seeded(21);
    if (gutters.room > 110) {
      for (const side of [0, 1]) {
        let y = 190 + place() * 120;
        while (y < page.footer) {
          const inset = 30 + place() * Math.min(gutters.room - 130, 60);
          component(side ? page.width - inset : inset, y, 1, place());
          y += 150 + place() * 260;
        }
      }
    }
    const scale = page.width < 768 ? 0.6 : 1;
    for (const [index, seam] of page.seams.slice(0, 3).entries()) {
      const step = page.width < 768 ? 78 : 112;
      for (let x = step; x < page.width - step / 2; x += step) {
        const pick = place();
        // The stats row sits right above the first seam.
        const below = place() > 0.5 || index === 0 ? 1 : -1;
        const jitter = (place() - 0.5) * 50;
        if (place() > 0.62) continue;
        component(x + jitter, seam + below * 48 * scale, scale, pick);
      }
    }
    instanced.forEach((mesh) => (mesh.instanceMatrix.needsUpdate = true));
  }

  return {
    group,
    layout,
    update(charge: number, _map: ChargeMap, view: THREE.Vector4) {
      uCharge.value = charge;
      grid.position.set(view.x, view.y, 0);
      grid.scale.set(view.z, view.w, 1);
    },
  };
}
