import * as THREE from "three";
import { COLORS, damp, standard, type Piece } from "../shared";

/** Where the trace ends: a gyroscope that spins up as the board is powered. */
export function createTerminal(): Piece {
  const object = new THREE.Group();
  const accent = new THREE.Color(COLORS.accent);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.52, 0.1, 64),
    standard("#15161a"),
  );
  base.rotation.x = Math.PI / 2;
  base.position.z = -0.5;

  const rings = [0.92, 0.74, 0.56].map((radius, i) => {
    const material = standard("#9a9ca4", {
      roughness: 0.25,
      metalness: 0.95,
      emissive: accent,
      emissiveIntensity: 0,
    });
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.028, 14, 110),
      material,
    );
    ring.rotation.set(0.5 + i * 0.6, 0.4 * i, 0);
    object.add(ring);
    return { ring, material };
  });

  const coreMaterial = new THREE.MeshBasicMaterial({ color: "#10241d" });
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.3, 1),
    coreMaterial,
  );
  const cage = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.35, 1)),
    new THREE.LineBasicMaterial({ color: COLORS.accent }),
  );
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPower: { value: 0 }, uAccent: { value: accent } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uPower;
        uniform vec3 uAccent;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          gl_FragColor = vec4(uAccent * pow(max(1.0 - d, 0.0), 2.6) * uPower * 0.8, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  glow.position.z = -0.4;
  object.add(base, core, cage, glow);

  const dark = new THREE.Color("#10241d");
  const bright = new THREE.Color("#c9ffe9");
  let power = 0;
  let spin = 0;
  return {
    object,
    place(rect) {
      const radius = Math.min(rect.w, rect.h) * 0.44;
      object.position.set(rect.x, -rect.y, radius * 0.9);
      object.scale.setScalar(radius);
    },
    update({ time, delta, pointer, power: target, still }) {
      power = still ? target : damp(power, target, 3, delta);
      if (!still) spin += delta * (0.25 + power * 2.1);
      rings.forEach(({ ring, material }, i) => {
        ring.rotation.x = 0.5 + i * 0.6 + spin * (0.5 + i * 0.22);
        ring.rotation.y = 0.4 * i + spin * (0.72 - i * 0.2);
        material.emissiveIntensity = power * 0.9;
      });
      core.rotation.set(spin * 0.5, spin * 0.7, 0);
      cage.rotation.copy(core.rotation);
      coreMaterial.color.lerpColors(dark, bright, power);
      core.scale.setScalar(1 + power * (0.12 + Math.sin(time * 5) * 0.05));
      (glow.material as THREE.ShaderMaterial).uniforms.uPower.value = power;
      object.rotation.set(-pointer.y * 0.25, pointer.x * 0.35, 0);
    },
  };
}
