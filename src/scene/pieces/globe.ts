import * as THREE from "three";
import { geoEquirectangular, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { GLOBE_LOCATIONS } from "@/lib/globeLocations";
import { bus } from "../bus";
import { COLORS, damp, type Piece } from "../shared";

const RAD = Math.PI / 180;

/** Longitude 0 faces the viewer, east is to the right. */
function onSphere(lon: number, lat: number, radius = 1) {
  const l = lon * RAD;
  const p = lat * RAD;
  return new THREE.Vector3(
    Math.cos(p) * Math.sin(l) * radius,
    Math.sin(p) * radius,
    Math.cos(p) * Math.cos(l) * radius,
  );
}

type World = Topology<{ countries: GeometryCollection }>;

/** Country outlines, or null: without them the globe still shows the route. */
export async function loadWorldMap() {
  try {
    const response = await fetch("/world-110m.json");
    return (await response.json()) as World;
  } catch {
    return null;
  }
}

/** Idle spin in radians per second: one turn in about twelve seconds. */
const SPIN = 0.52;
/** How long the globe stays on a milestone that was picked by hand. */
const HOLD_MS = 5000;

function drawLand(world: World) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  const projection = geoEquirectangular()
    .scale(canvas.width / (2 * Math.PI))
    .translate([canvas.width / 2, canvas.height / 2]);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  geoPath(projection, ctx)(feature(world, world.objects.countries));
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

function borderLines(world: World) {
  const points: number[] = [];
  const borders = mesh(world, world.objects.countries);
  for (const line of borders.coordinates) {
    for (let i = 1; i < line.length; i++) {
      const a = onSphere(line[i - 1][0], line[i - 1][1], 1.002);
      const b = onSphere(line[i][0], line[i][1], 1.002);
      points.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  return new THREE.BufferGeometry().setAttribute(
    "position",
    new THREE.Float32BufferAttribute(points, 3),
  );
}

/**
 * The career path on a globe that keeps turning. Picking a milestone swings it
 * to that city for a few seconds, and dragging spins it by hand.
 */
export function createGlobe(world: World | null): Piece {
  const object = new THREE.Group();
  const globe = new THREE.Group();
  object.add(globe);

  const uLand = { value: new THREE.Texture() as THREE.Texture };
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(1, 72, 48),
    new THREE.ShaderMaterial({
      uniforms: { uLand, uAccent: { value: new THREE.Color(COLORS.accent) } },
      vertexShader: /* glsl */ `
        varying vec3 vPlace;
        varying vec3 vNormalView;
        void main() {
          vPlace = position;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uLand;
        uniform vec3 uAccent;
        varying vec3 vPlace;
        varying vec3 vNormalView;
        void main() {
          vec3 p = normalize(vPlace);
          vec2 uv = vec2(atan(p.x, p.z) / 6.2831853 + 0.5, asin(clamp(p.y, -1.0, 1.0)) / 3.1415927 + 0.5);
          float land = texture2D(uLand, uv).r;
          vec3 n = normalize(vNormalView);
          float light = 0.25 + 0.75 * max(dot(n, normalize(vec3(-0.55, 0.5, 0.7))), 0.0);
          float rim = pow(1.0 - max(n.z, 0.0), 2.6);

          vec2 cell = abs(fract(uv * vec2(24.0, 12.0)) - 0.5);
          float lines = smoothstep(0.485, 0.5, max(cell.x, cell.y));

          vec3 ocean = vec3(0.004, 0.018, 0.018) * (0.6 + light) + uAccent * lines * 0.05;
          vec3 ground = uAccent * (0.06 + 0.2 * light);
          vec3 color = mix(ocean, ground, land) + uAccent * rim * 0.4;
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  globe.add(sphere);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1.16, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uAccent: { value: new THREE.Color(COLORS.accent) } },
      vertexShader: `varying vec3 vN; void main() { vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uAccent;
        varying vec3 vN;
        void main() {
          gl_FragColor = vec4(uAccent * pow(max(-vN.z, 0.0), 2.4) * 0.5, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  object.add(halo);

  if (world) {
    uLand.value = drawLand(world);
    globe.add(
      new THREE.LineSegments(
        borderLines(world),
        new THREE.LineBasicMaterial({
          color: COLORS.accent,
          transparent: true,
          opacity: 0.55,
        }),
      ),
    );
  }

  // Cities and the route between them, amber against the green map.
  const amber = new THREE.Color(COLORS.amber);
  const cities = GLOBE_LOCATIONS.map(({ lon, lat }) => {
    const up = onSphere(lon, lat);
    const pin = new THREE.Group();
    pin.position.copy(up);
    pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 16, 12),
      new THREE.MeshBasicMaterial({ color: amber }),
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1, 40),
      new THREE.MeshBasicMaterial({
        color: amber,
        transparent: true,
        depthWrite: false,
      }),
    );
    ring.position.z = 0.008;
    pin.add(dot, ring);
    globe.add(pin);
    return { dot, ring };
  });

  const routes = GLOBE_LOCATIONS.slice(1).map((to, i) => {
    const from = GLOBE_LOCATIONS[i];
    const a = onSphere(from.lon, from.lat);
    const b = onSphere(to.lon, to.lat);
    const angle = a.angleTo(b);
    const points = Array.from({ length: 41 }, (_, k) => {
      const t = k / 40;
      const along = a
        .clone()
        .multiplyScalar(Math.sin((1 - t) * angle))
        .addScaledVector(b, Math.sin(t * angle))
        .normalize();
      return along.multiplyScalar(
        1.005 + Math.sin(t * Math.PI) * (0.05 + angle * 0.22),
      );
    });
    const curve = new THREE.CatmullRomCurve3(points);
    const uDrawn = { value: 0 };
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 48, 0.0055, 6),
      new THREE.ShaderMaterial({
        transparent: true,
        uniforms: { uDrawn, uColor: { value: amber } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uDrawn;
          uniform vec3 uColor;
          varying vec2 vUv;
          void main() {
            float on = step(vUv.x, uDrawn);
            float tip = on * exp(-(uDrawn - vUv.x) * 16.0) * step(uDrawn, 0.995);
            gl_FragColor = vec4(uColor * (1.0 + tip * 2.0), mix(0.14, 1.0, on));
            #include <colorspace_fragment>
          }
        `,
      }),
    );
    globe.add(tube);
    return { curve, uDrawn };
  });
  const traveller = new THREE.Mesh(
    new THREE.SphereGeometry(0.014, 14, 10),
    new THREE.MeshBasicMaterial({ color: "#fff3d6" }),
  );
  globe.add(traveller);

  /** Journey position: 0 is the first city, 3 the last. */
  let journey = GLOBE_LOCATIONS.length - 1;
  const here = new THREE.Vector3();
  /** Longitude and latitude facing the viewer, and the current spin. */
  let facing = GLOBE_LOCATIONS[journey].lon * RAD;
  let tilt = 0.45;
  let spin = SPIN;

  return {
    object,
    place(rect) {
      const radius = Math.min(rect.w, rect.h) * 0.41;
      object.position.set(rect.x, -rect.y, 0);
      object.scale.setScalar(radius);
    },
    update({ time, delta, pointer, still }) {
      journey = still ? bus.job : damp(journey, bus.job, 2.2, delta);
      if (Math.abs(journey - bus.job) < 0.002) journey = bus.job;

      routes.forEach((route, i) => {
        route.uDrawn.value = THREE.MathUtils.clamp(journey - i, 0, 1);
      });
      const leg = Math.min(Math.floor(journey), routes.length - 1);
      routes[leg].curve.getPointAt(
        THREE.MathUtils.clamp(journey - leg, 0, 1),
        here,
      );
      traveller.position.copy(here);
      traveller.visible = journey !== bus.job;

      here.normalize();
      const lon = Math.atan2(here.x, here.z);
      const lat = Math.asin(here.y);
      const held = still || performance.now() - bus.jobPickedAt < HOLD_MS;
      const { drag } = bus;
      if (still) {
        facing = lon;
        tilt = lat * 0.8;
      } else if (drag.active) {
        facing -= drag.x * 0.006;
        tilt = THREE.MathUtils.clamp(tilt + drag.y * 0.005, -1.1, 1.1);
        // Letting go keeps the throw, which then settles into the idle spin.
        const thrown = (drag.x * 0.006) / Math.max(delta, 0.008);
        spin = damp(spin, THREE.MathUtils.clamp(thrown, -6, 6), 14, delta);
      } else if (held) {
        // Shortest way round to the traveller, or the city once it has landed.
        const gap = Math.atan2(Math.sin(lon - facing), Math.cos(lon - facing));
        facing += gap * (1 - Math.exp(-3.2 * delta));
        tilt = damp(tilt, lat * 0.8, 3, delta);
        spin = 0;
      } else {
        spin = damp(spin, SPIN, 1.3, delta);
        facing -= spin * delta;
        tilt = damp(tilt, 0.45, 0.9, delta);
      }
      drag.x = 0;
      drag.y = 0;
      globe.rotation.set(
        tilt - pointer.y * 0.06,
        -facing + (still ? 0 : pointer.x * 0.08),
        0,
      );

      cities.forEach(({ dot, ring }, i) => {
        const active = i === bus.job;
        dot.scale.setScalar(active ? 1.5 : 1);
        const beat = still ? 0.5 : (time * 0.7) % 1;
        ring.visible = active;
        ring.scale.setScalar(0.03 + beat * 0.1);
        (ring.material as THREE.MeshBasicMaterial).opacity = 1 - beat;
      });
    },
  };
}
