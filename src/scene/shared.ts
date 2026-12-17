import * as THREE from "three";
import type { PageLayout, Rect } from "./layout";

export const COLORS = {
  background: "#0a0a0b",
  foreground: "#f4f4f2",
  accent: "#00e39a",
  amber: "#ffb020",
  line: "#2a2a2e",
};

/** Uniforms every shader can read; updated once per frame by the world. */
export const shared = {
  uTime: { value: 0 },
  /** 0 while travelling, 1 once the trace has reached its end. */
  uPower: { value: 0 },
  /** Where the light currently is, in world units. */
  uHead: { value: new THREE.Vector2() },
  uPointer: { value: new THREE.Vector2(-9999, -9999) },
};

export type Frame = {
  time: number;
  delta: number;
  /** Pointer from -1 to 1 across the viewport. */
  pointer: THREE.Vector2;
  /** Pointer in page pixels, y down. */
  pointerPage: THREE.Vector2;
  scroll: number;
  power: number;
  still: boolean;
};

/** A 3D object that occupies one slot in the page. */
export type Piece = {
  object: THREE.Object3D;
  /** Called on every relayout; world units are page pixels, y up. */
  place(rect: Rect, page: PageLayout): void;
  update(frame: Frame): void;
};

export function standard(
  color: THREE.ColorRepresentation,
  options: THREE.MeshStandardMaterialParameters = {},
) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.45,
    metalness: 0.55,
    ...options,
  });
}

/** Frame-rate independent easing toward a target. */
export function damp(
  current: number,
  target: number,
  speed: number,
  delta: number,
) {
  return target + (current - target) * Math.exp(-speed * delta);
}

const VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
export { VERTEX as WORLD_VERTEX };

/** Deterministic random numbers, so a relayout never reshuffles the board. */
export function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}
