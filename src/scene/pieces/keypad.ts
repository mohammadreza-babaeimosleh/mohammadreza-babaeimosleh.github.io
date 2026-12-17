import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { SKILL_ROWS } from "@/lib/skillRows";
import { bus } from "../bus";
import { COLORS, damp, seeded, standard, type Piece } from "../shared";

const TILE = 128;
const COLUMNS = 5;
/** Keypad size in key units. */
const WIDTH = 6;
const DEPTH = SKILL_ROWS.length;
const GAP = 0.1;
const CAP_HEIGHT = 0.5;
const CAP_REST = 0.42;

type Key = {
  label: string;
  row: number;
  column: number;
  x: number;
  y: number;
  w: number;
};

// Every row spans the full width, so shorter rows get wider keys.
const KEYS: Key[] = SKILL_ROWS.flatMap((row, r) => {
  const w = WIDTH / row.items.length;
  return row.items.map((item, c) => ({
    label: item.label,
    row: r,
    column: c,
    x: (c + 0.5) * w - WIDTH / 2,
    y: DEPTH / 2 - r - 0.5,
    w,
  }));
});
const ATLAS_ROWS = Math.ceil(KEYS.length / COLUMNS);

/**
 * Draws every skill icon onto one texture as a white mask. The icons come from
 * hidden SVGs the React side renders, so the scene uses the same artwork.
 */
export async function drawSkillIcons(source: HTMLElement) {
  const canvas = document.createElement("canvas");
  canvas.width = COLUMNS * TILE;
  canvas.height = ATLAS_ROWS * TILE;
  const ctx = canvas.getContext("2d")!;

  await Promise.all(
    KEYS.map(async (key, i) => {
      const svg = source.querySelector<SVGElement>(
        `[data-icon="${key.label}"] svg`,
      );
      if (!svg) return;
      const copy = svg.cloneNode(true) as SVGElement;
      copy.setAttribute("width", String(TILE));
      copy.setAttribute("height", String(TILE));
      copy.style.color = "#fff";
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        new XMLSerializer().serializeToString(copy),
      )}`;
      try {
        await image.decode();
        const inset = 8;
        ctx.drawImage(
          image,
          (i % COLUMNS) * TILE + inset,
          Math.floor(i / COLUMNS) * TILE + inset,
          TILE - inset * 2,
          TILE - inset * 2,
        );
      } catch {
        // A missing icon leaves a blank key.
      }
    }),
  );

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

/** A key cap: a rounded block that narrows toward the top. */
function capGeometry(w: number) {
  const size = 1 - GAP;
  const geometry = new RoundedBoxGeometry(w - GAP, size, CAP_HEIGHT, 4, 0.1);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const t = position.getZ(i) / CAP_HEIGHT + 0.5;
    const x = position.getX(i);
    const y = position.getY(i);
    position.setX(i, x * (1 - (t * 0.2) / (w - GAP)));
    position.setY(i, y * (1 - (t * 0.2) / size) + t * 0.03);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * The skills as a keypad: one key per skill, one lit colour per group. It types
 * by itself, presses under the pointer and ripples when clicked.
 */
export function createKeypad(icons: THREE.Texture) {
  const object = new THREE.Group();
  const pad = new THREE.Group();
  object.add(pad);
  const colors = SKILL_ROWS.map((row) => new THREE.Color(row.color));

  const base = new THREE.Mesh(
    new RoundedBoxGeometry(WIDTH + 0.7, DEPTH + 0.7, 0.5, 4, 0.16),
    standard("#1a1b20", { roughness: 0.38, metalness: 0.75 }),
  );
  base.position.z = -0.12;
  const well = new THREE.Mesh(
    new THREE.BoxGeometry(WIDTH + 0.16, DEPTH + 0.16, 0.02),
    new THREE.MeshBasicMaterial({ color: "#050506" }),
  );
  well.position.z = 0.135;
  const trim = new THREE.Mesh(
    new RoundedBoxGeometry(WIDTH + 0.74, DEPTH + 0.74, 0.05, 2, 0.02),
    new THREE.MeshBasicMaterial({ color: COLORS.accent }),
  );
  trim.position.z = -0.28;
  pad.add(base, well, trim);

  // Per-key state shared by the glow under each cap and the icon on top of it.
  const heats = new THREE.InstancedBufferAttribute(
    new Float32Array(KEYS.length),
    1,
  );
  const tints = new THREE.InstancedBufferAttribute(
    new Float32Array(KEYS.flatMap((key) => colors[key.row].toArray())),
    3,
  );
  const uniforms = { uMap: { value: icons } };

  const glowGeometry = new THREE.PlaneGeometry(1, 1);
  glowGeometry.setAttribute("aHeat", heats);
  glowGeometry.setAttribute("aTint", tints);
  const glows = new THREE.InstancedMesh(
    glowGeometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aHeat;
        attribute vec3 aTint;
        varying vec2 vUv;
        varying vec3 vColor;
        void main() {
          vUv = uv;
          vColor = aTint * (0.32 + aHeat * 0.9);
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vColor;
        void main() {
          vec2 edge = smoothstep(0.0, 0.16, vUv) * smoothstep(0.0, 0.16, 1.0 - vUv);
          gl_FragColor = vec4(vColor * edge.x * edge.y, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
    KEYS.length,
  );
  glows.frustumCulled = false;
  pad.add(glows);

  const iconGeometry = new THREE.PlaneGeometry(0.54, 0.54);
  iconGeometry.setAttribute("aHeat", heats);
  iconGeometry.setAttribute("aTint", tints);
  iconGeometry.setAttribute(
    "aTile",
    new THREE.InstancedBufferAttribute(
      new Float32Array(
        KEYS.flatMap((_, i) => [
          i % COLUMNS,
          ATLAS_ROWS - 1 - Math.floor(i / COLUMNS),
        ]),
      ),
      2,
    ),
  );
  const faces = new THREE.InstancedMesh(
    iconGeometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: /* glsl */ `
        attribute float aHeat;
        attribute vec3 aTint;
        attribute vec2 aTile;
        varying vec2 vUv;
        varying vec3 vColor;
        void main() {
          vUv = (aTile + uv) / vec2(${COLUMNS}.0, ${ATLAS_ROWS}.0);
          // Coloured legend at rest, dark legend once the cap itself is lit.
          vColor = mix(mix(aTint, vec3(1.0), 0.25), vec3(0.004), smoothstep(0.36, 0.44, aHeat));
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec2 vUv;
        varying vec3 vColor;
        void main() {
          gl_FragColor = vec4(vColor, texture2D(uMap, vUv).a);
          #include <colorspace_fragment>
        }
      `,
    }),
    KEYS.length,
  );
  faces.frustumCulled = false;
  pad.add(faces);

  const caps = SKILL_ROWS.map((row) => {
    const mesh = new THREE.InstancedMesh(
      capGeometry(WIDTH / row.items.length),
      standard("#ffffff", { roughness: 0.5, metalness: 0.12 }),
      row.items.length,
    );
    mesh.frustumCulled = false;
    pad.add(mesh);
    return mesh;
  });

  const state = KEYS.map(() => ({ press: 0, heat: 0, typed: -10 }));
  const random = seeded(9);
  const charcoal = new THREE.Color("#2a2c33");
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();
  let unit = 60;
  let hovered = -1;
  let nextType = 1;
  let ripple = { x: 0, y: 0, start: -10 };
  let now = 0;

  const piece: Piece = {
    object,
    place(rect) {
      unit = Math.min(rect.w / 8.4, rect.h / 6);
      object.position.set(rect.x, -rect.y, unit * 1.4);
      pad.scale.setScalar(unit);
    },
    update({ time, delta, pointer, still }) {
      now = time;
      pad.rotation.set(
        -0.64 - pointer.y * 0.1 + Math.sin(time * 0.45) * 0.03,
        pointer.x * 0.14,
        0.24 + Math.sin(time * 0.32) * 0.05,
      );
      pad.position.z = Math.sin(time * 0.8) * unit * 0.06;

      const group = bus.skillGroup;
      const idle = group < 0 && hovered < 0 && !still;
      if (idle && time > nextType) {
        state[Math.floor(random() * KEYS.length)].typed = time;
        nextType = time + 0.16 + random() * 0.5;
      }

      KEYS.forEach((key, i) => {
        const key_ = state[i];
        const since = time - key_.typed;
        const typed = since < 0.13 ? 1 : 0;
        const wave =
          (time - ripple.start) * 9 -
          Math.hypot(key.x - ripple.x, key.y - ripple.y);
        const hit = wave > 0 && wave < 0.9 ? 1 : 0;
        const inGroup = group === key.row;

        const press = i === hovered || typed || hit ? 1 : 0;
        const heat = press || (inGroup && hovered < 0) ? 1 : 0;
        key_.press = damp(key_.press, press, press ? 34 : 13, delta);
        key_.heat = damp(key_.heat, heat, heat ? 26 : 4.5, delta);

        const lift = inGroup && i !== hovered ? 0.1 : 0;
        const z = CAP_REST + lift - key_.press * 0.2;
        caps[key.row].setMatrixAt(
          key.column,
          matrix.makeTranslation(key.x, key.y, z),
        );
        color.copy(charcoal).lerp(colors[key.row], key_.heat * 0.92);
        if (group >= 0 && !inGroup) color.multiplyScalar(0.45);
        caps[key.row].setColorAt(key.column, color);
        faces.setMatrixAt(
          i,
          matrix.makeTranslation(
            key.x,
            key.y + 0.03,
            z + CAP_HEIGHT / 2 + 0.006,
          ),
        );
        matrix.makeScale(key.w + 0.12, 1.12, 1);
        matrix.setPosition(key.x, key.y, 0.15);
        glows.setMatrixAt(i, matrix);
        heats.setX(i, key_.heat);
      });
      heats.needsUpdate = true;
      faces.instanceMatrix.needsUpdate = true;
      glows.instanceMatrix.needsUpdate = true;
      caps.forEach((mesh) => {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      });
    },
  };

  const inverse = new THREE.Matrix4();
  const ray = new THREE.Ray();
  const spot = new THREE.Vector3();
  const surface = new THREE.Plane(
    new THREE.Vector3(0, 0, 1),
    -(CAP_REST + CAP_HEIGHT / 2),
  );
  return {
    ...piece,
    /** The key a world-space ray points at, with the top of its cap. */
    pick(worldRay: THREE.Ray | null) {
      hovered = -1;
      if (!worldRay) return null;
      pad.updateWorldMatrix(true, false);
      ray.copy(worldRay).applyMatrix4(inverse.copy(pad.matrixWorld).invert());
      if (!ray.intersectPlane(surface, spot)) return null;
      hovered = KEYS.findIndex(
        (key) =>
          Math.abs(spot.x - key.x) < key.w / 2 &&
          Math.abs(spot.y - key.y) < 0.5,
      );
      if (hovered < 0) return null;
      const key = KEYS[hovered];
      return {
        label: key.label,
        group: key.row,
        top: pad.localToWorld(new THREE.Vector3(key.x, key.y + 0.5, 0.7)),
      };
    },
    /** Sends a wave of presses out from the key under the pointer. */
    click() {
      if (hovered < 0) return;
      ripple = { x: KEYS[hovered].x, y: KEYS[hovered].y, start: now };
    },
  };
}
