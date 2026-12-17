import * as THREE from "three";
import type { Rect } from "../layout";
import { COLORS, damp, seeded, type Piece } from "../shared";

const COLS = 40;
const ROWS = 50;
/** Seconds a wave needs to cross the portrait. */
const SWEEP = 2.6;

/**
 * The portrait as a wall of small photo tiles. At rest they form the sharp
 * picture; they rise under the pointer, flip over in waves, tear sideways in
 * short glitches and drift apart as the hero scrolls away. All of that happens
 * in the vertex shader, so the 2,000 tiles cost a single draw call.
 */
export function createPortrait(photo: THREE.Texture): Piece {
  const object = new THREE.Group();
  const body = new THREE.Group();
  object.add(body);

  const random = seeded(3);
  const cells = new Float32Array(COLS * ROWS * 2);
  const noise = new Float32Array(COLS * ROWS * 3);
  for (let i = 0; i < COLS * ROWS; i++) {
    cells[i * 2] = i % COLS;
    cells[i * 2 + 1] = Math.floor(i / COLS);
    for (let k = 0; k < 3; k++) noise[i * 3 + k] = random();
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = box.index;
  geometry.setAttribute("position", box.getAttribute("position"));
  geometry.setAttribute("normal", box.getAttribute("normal"));
  geometry.setAttribute("aCell", new THREE.InstancedBufferAttribute(cells, 2));
  geometry.setAttribute("aNoise", new THREE.InstancedBufferAttribute(noise, 3));
  geometry.instanceCount = COLS * ROWS;

  const uniforms = {
    uMap: { value: photo },
    uSize: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector2() },
    uHover: { value: 0 },
    uSweep: { value: 0 },
    uGlitch: { value: 0 },
    uLeave: { value: 0 },
    uAccent: { value: new THREE.Color(COLORS.accent) },
  };
  const tiles = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        attribute vec2 aCell;
        attribute vec3 aNoise;
        uniform vec2 uSize;
        uniform float uTime;
        uniform vec2 uPointer;
        uniform float uHover;
        uniform float uSweep;
        uniform float uGlitch;
        uniform float uLeave;
        varying vec2 vUv;
        varying float vFace;
        varying float vLift;
        varying float vTorn;

        const vec2 GRID = vec2(${COLS}.0, ${ROWS}.0);

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        mat2 turn(float a) {
          float s = sin(a);
          float c = cos(a);
          return mat2(c, s, -s, c);
        }

        void main() {
          vec2 centre = (aCell + 0.5) / GRID;
          vec2 home = (centre - 0.5) * uSize;
          vec3 place = vec3(home, 0.0);
          vec3 local = position * vec3(uSize / GRID, 11.0);

          // Each tile flips once as the wave front passes it.
          float order = (centre.x + (1.0 - centre.y)) * 0.5 * 0.72 + aNoise.x * 0.06;
          float flip = smoothstep(order, order + 0.22, uSweep);
          float air = sin(flip * 3.14159);
          place.z += air * 46.0;

          // Tiles near the pointer rise and lean away from it.
          vec2 away = home - uPointer;
          float near = uHover * exp(-dot(away, away) / 4200.0);
          place.z += near * (30.0 + aNoise.z * 46.0);
          place.xy += away * near * 0.22;

          // Short glitches slide whole bands of tiles.
          float beat = floor(uTime * 10.0);
          float band = floor(centre.y * (8.0 + floor(hash(vec2(beat, 1.0)) * 7.0)));
          vTorn = uGlitch * step(0.66, hash(vec2(band, beat)));
          place.x += vTorn * (hash(vec2(band, beat + 4.0)) - 0.5) * 90.0;
          place.z += vTorn * hash(vec2(band, beat + 9.0)) * 34.0;

          // Leaving the hero: tiles come loose and shrink away.
          float loose = smoothstep(aNoise.y * 0.6, aNoise.y * 0.6 + 0.4, uLeave);
          place += loose * vec3((aNoise.xz - 0.5) * vec2(360.0, 260.0), 120.0 + aNoise.z * 260.0);

          float size = (1.0 - near * 0.14) * (1.0 - loose * 0.92);
          local *= size;
          vec3 facing = normal;
          mat2 spin = turn(flip * 6.28318 + loose * (aNoise.x - 0.5) * 9.0 - away.x * near * 0.011);
          local.xz = spin * local.xz;
          facing.xz = spin * facing.xz;
          mat2 lean = turn(away.y * near * 0.011 + loose * (aNoise.z - 0.5) * 7.0);
          local.yz = lean * local.yz;
          facing.yz = lean * facing.yz;

          // The front carries its piece of the photo, the rest a flat colour.
          vUv = normal.z > 0.5 ? (aCell + position.xy + 0.5) / GRID : centre;
          vFace = normal.z > 0.5 ? 1.0 : (normal.z < -0.5 ? -1.0 : 0.0);
          vLift = clamp(air + near + loose, 0.0, 1.0) * (0.35 + 0.65 * abs(facing.z));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(place + local, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uGlitch;
        uniform vec3 uAccent;
        varying vec2 vUv;
        varying float vFace;
        varying float vLift;
        varying float vTorn;
        void main() {
          float split = uGlitch * 0.006 + vTorn * 0.018;
          vec3 color = vec3(
            texture2D(uMap, vUv + vec2(split, 0.0)).r,
            texture2D(uMap, vUv).g,
            texture2D(uMap, vUv - vec2(split, 0.0)).b
          );
          if (vFace < -0.5) color = uAccent * (0.25 + 0.75 * vLift);
          else if (vFace < 0.5) color = color * 0.32 + uAccent * 0.1 * vLift;
          else color *= 1.0 + vLift * 0.12;
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  tiles.frustumCulled = false;
  body.add(tiles);

  // A thin outline set back behind the tiles gives the wall its depth.
  const outline = new THREE.InstancedMesh(
    box,
    new THREE.MeshBasicMaterial({ color: COLORS.accent }),
    4,
  );
  outline.frustumCulled = false;
  outline.position.set(16, -16, -46);
  body.add(outline);

  const matrix = new THREE.Matrix4();
  const identity = new THREE.Quaternion();
  const at = new THREE.Vector3();
  const scale = new THREE.Vector3();

  let slot: Rect = { x: 0, y: 0, w: 1, h: 1 };
  let sweep = 0;
  let nextSweep = 0.5;
  let nextGlitch = 5;
  let glitchEnd = 0;

  return {
    object,
    place(rect) {
      slot = rect;
      object.position.set(rect.x, -rect.y, 46);
      uniforms.uSize.value.set(rect.w, rect.h);
      const bars: [number, number, number, number][] = [
        [0, rect.h / 2, rect.w, 1.5],
        [0, -rect.h / 2, rect.w, 1.5],
        [rect.w / 2, 0, 1.5, rect.h],
        [-rect.w / 2, 0, 1.5, rect.h],
      ];
      bars.forEach(([x, y, w, h], i) => {
        matrix.compose(at.set(x, y, 0), identity, scale.set(w, h, 1.5));
        outline.setMatrixAt(i, matrix);
      });
      outline.instanceMatrix.needsUpdate = true;
    },
    update({ time, delta, pointer, pointerPage, scroll, still }) {
      uniforms.uTime.value = time;
      if (still) {
        body.rotation.set(0, -0.14, 0);
        return;
      }

      const x = pointerPage.x - slot.x;
      const y = slot.y - pointerPage.y;
      const over =
        Math.abs(x) < slot.w / 2 + 30 && Math.abs(y) < slot.h / 2 + 30;
      uniforms.uHover.value = damp(
        uniforms.uHover.value,
        over ? 1 : 0,
        6,
        delta,
      );
      if (over) {
        uniforms.uPointer.value.x = damp(
          uniforms.uPointer.value.x,
          x,
          12,
          delta,
        );
        uniforms.uPointer.value.y = damp(
          uniforms.uPointer.value.y,
          y,
          12,
          delta,
        );
      }

      if (time > nextSweep) {
        sweep += delta / SWEEP;
        if (sweep >= 1) {
          sweep = 0;
          nextSweep = time + 7;
        }
      }
      uniforms.uSweep.value = sweep;

      if (time > nextGlitch) {
        glitchEnd = time + 0.45 + Math.random() * 0.4;
        nextGlitch = glitchEnd + 4 + Math.random() * 4;
      }
      uniforms.uGlitch.value = time < glitchEnd ? 1 : 0;

      const gone = (scroll - (slot.y - slot.h / 2 - 72)) / slot.h;
      uniforms.uLeave.value = THREE.MathUtils.smoothstep(gone, 0.35, 1.05);

      const turnY = pointer.x * 0.26 - 0.1 + Math.sin(time * 0.5) * 0.04;
      const turnX = -pointer.y * 0.2 + Math.sin(time * 0.37) * 0.03;
      body.rotation.y = damp(body.rotation.y, turnY, 5, delta);
      body.rotation.x = damp(body.rotation.x, turnX, 5, delta);
    },
  };
}
