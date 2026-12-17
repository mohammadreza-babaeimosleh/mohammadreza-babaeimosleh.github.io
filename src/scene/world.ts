import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { bus, type SlotName } from "./bus";
import {
  buildChargeMap,
  chamfer,
  measurePage,
  routeTrace,
  type ChargeMap,
} from "./layout";
import { COLORS, damp, shared, type Frame, type Piece } from "./shared";
import { createBoard } from "./pieces/board";
import { createGlobe, loadWorldMap } from "./pieces/globe";
import { createKeypad, drawSkillIcons } from "./pieces/keypad";
import { createPortrait } from "./pieces/portrait";
import {
  createBytes,
  createCity,
  createGait,
  createTryOn,
} from "./pieces/projects";
import { createTerminal } from "./pieces/terminal";

/** How far the canvas extends past the viewport, as a share of its height. */
const OVERSCAN = 0.16;
/** Upper limit for the canvas, so large monitors cost no more than a laptop. */
const MAX_PIXELS = 4_200_000;

/**
 * One scene for the whole page. World units are page pixels with y up, so a 3D
 * object sits exactly where its slot is in the layout at any screen size.
 *
 * The canvas is positioned in the document, not fixed to the screen: the
 * browser scrolls it together with the text, and each frame it is moved back
 * over the viewport and redrawn. If a frame is late the picture is still in
 * the right place, only its perspective is slightly old.
 *
 * The camera never turns. It moves in front of the page and its frustum is
 * skewed to compensate, so the page plane stays put while everything in front
 * of it shifts, like looking through a window.
 */
export async function createWorld(options: {
  layer: HTMLElement;
  canvas: HTMLCanvasElement;
  icons: HTMLElement;
  photo: string;
  reduceMotion: boolean;
}) {
  const { layer, canvas, icons, reduceMotion } = options;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(COLORS.background, 1);

  const scene = new THREE.Scene();
  const environment = new THREE.PMREMGenerator(renderer);
  scene.environment = environment.fromScene(
    new RoomEnvironment(),
    0.04,
  ).texture;
  scene.environmentIntensity = 0.5;
  environment.dispose();

  const key = new THREE.DirectionalLight("#ffffff", 1.5);
  key.position.set(-0.6, 0.8, 1);
  const spark = new THREE.PointLight(COLORS.accent, 90000, 620, 2);
  scene.add(key, spark);

  const camera = new THREE.PerspectiveCamera();

  let photo: THREE.Texture;
  let iconTexture: THREE.Texture;
  let worldMap: Awaited<ReturnType<typeof loadWorldMap>>;
  try {
    [photo, iconTexture, worldMap] = await Promise.all([
      new THREE.TextureLoader().loadAsync(options.photo),
      drawSkillIcons(icons),
      loadWorldMap(),
    ]);
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  photo.colorSpace = THREE.SRGBColorSpace;
  photo.anisotropy = 4;

  const board = createBoard();
  const keypad = createKeypad(iconTexture);
  const pieces: Record<SlotName, Piece> = {
    portrait: createPortrait(photo),
    skills: keypad,
    city: createCity(),
    tryon: createTryOn(),
    gait: createGait(),
    bytes: createBytes(),
    globe: createGlobe(worldMap),
    terminal: createTerminal(),
  };
  scene.add(board.group, ...Object.values(pieces).map((p) => p.object));

  const entries = Object.entries(pieces) as [SlotName, Piece][];

  // --- Layout
  let page = measurePage();
  let map: ChargeMap;
  let canvasHeight = 0;
  let pixelRatio = 1;
  let dirty = true;

  function maxPixelRatio() {
    return Math.min(
      window.devicePixelRatio || 1,
      page.width < 768 ? 1.5 : 1.75,
      Math.sqrt(MAX_PIXELS / (page.width * canvasHeight)),
    );
  }

  // Only what actually moved is rebuilt: a page that grows by a line of text
  // must not cost a dropped frame.
  const placed = new Map<string, string>();
  function changed(key: string, value: unknown) {
    const text = JSON.stringify(value);
    if (placed.get(key) === text) return false;
    placed.set(key, text);
    return true;
  }

  function relayout() {
    page = measurePage();
    if (changed("board", page)) {
      const path = chamfer(routeTrace(page), 26);
      map = buildChargeMap(path);
      board.layout(page, path);
    }
    for (const [name, piece] of entries) {
      const rect = page.slots[name];
      piece.object.visible = Boolean(rect);
      if (rect && changed(name, [rect, page.width])) piece.place(rect, page);
    }
    if (changed("canvas", [page.width, page.viewport])) {
      canvasHeight = Math.round(page.viewport * (1 + OVERSCAN * 2));
      pixelRatio = maxPixelRatio();
      resize();
    }
    dirty = true;
  }

  function resize() {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(page.width, canvasHeight);
  }

  // --- Input
  const pointer = new THREE.Vector2();
  const pointerTarget = new THREE.Vector2();
  const pointerPixels = new THREE.Vector2(-9999, -9999);
  let pointerMoved = false;
  const scope = document.querySelector<HTMLElement>(".skills-scope");
  const label = document.querySelector<HTMLElement>("[data-skill-label]");

  function onPointerMove(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    pointerPixels.set(event.clientX, event.clientY);
    pointerTarget.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      1 - (event.clientY / window.innerHeight) * 2,
    );
    pointerMoved = true;
  }

  const corner = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const projected = new THREE.Vector3();
  const pointerPage = new THREE.Vector2();

  let pickedGroup = -1;
  function pickSkill() {
    const rect = page.slots.skills;
    if (!rect || !scope || !label) return;
    const inside =
      Math.abs(pointerPage.x - rect.x) < rect.w / 2 + 20 &&
      Math.abs(pointerPage.y - rect.y) < rect.h / 2 + 20;
    if (!inside && pickedGroup < 0) return;

    corner.set(
      (pointerPixels.x / page.width) * 2 - 1,
      1 - ((pointerPixels.y + page.viewport * OVERSCAN) / canvasHeight) * 2,
    );
    raycaster.setFromCamera(corner, camera);
    const hit = keypad.pick(inside ? raycaster.ray : null);
    if (hit) {
      // Label position inside the slot, above the key.
      projected.copy(hit.top).project(camera);
      const x = ((projected.x + 1) / 2) * page.width;
      const y =
        ((1 - projected.y) / 2) * canvasHeight +
        lastScroll -
        page.viewport * OVERSCAN;
      label.textContent = hit.label;
      label.style.transform = `translate(${x - rect.x + rect.w / 2}px, ${
        y - rect.y + rect.h / 2
      }px) translate(-50%, -130%)`;
    }
    const group = hit ? hit.group : -1;
    if (group !== pickedGroup) {
      pickedGroup = group;
      bus.skillGroup = group;
      scope.dataset.picked = group < 0 ? "" : String(group);
      label.dataset.visible = String(group >= 0);
    }
  }

  function onPointerDown(event: PointerEvent) {
    pointerPixels.set(event.clientX, event.clientY);
    pointerPage.set(event.clientX, event.clientY + window.scrollY);
    pickSkill();
    keypad.click();
    pointerMoved = true;
  }

  // --- Frame loop
  const eye = new THREE.Vector2();
  const view = new THREE.Vector4();
  let charge = 0;
  let power = 0;
  let lastScroll = window.scrollY;
  let velocity = 0;
  let lastTime = performance.now();
  let time = 0;
  let raf = 0;
  let running = false;

  // Steps the resolution down when the machine cannot keep up. Some browsers
  // cap the frame rate instead (battery saving, for one); there a lower
  // resolution gains nothing, so the step is undone and left alone.
  const samples: number[] = [];
  let beforeStep: { ratio: number; frame: number } | null = null;
  let adapting = true;
  function watchSpeed(elapsed: number) {
    if (!adapting || elapsed > 250) return;
    if (samples.length < 60) samples.push(elapsed);
    // Resizing the canvas costs a frame itself, so wait until the page rests.
    if (samples.length < 60 || Math.abs(velocity) > 4) return;
    const frame = samples.sort((a, b) => a - b)[samples.length >> 1];
    samples.length = 0;

    if (beforeStep && frame > beforeStep.frame * 0.88) {
      pixelRatio = beforeStep.ratio;
      adapting = false;
      resize();
      return;
    }
    beforeStep = null;
    if (frame > 24 && pixelRatio > 0.75) {
      beforeStep = { ratio: pixelRatio, frame };
      pixelRatio = Math.max(pixelRatio * 0.7, 0.75);
      resize();
    }
  }

  function draw(now: number) {
    const elapsed = now - lastTime;
    lastTime = now;
    const delta = Math.min(elapsed / 1000, 0.05);
    if (!reduceMotion) time += delta;

    const scroll = window.scrollY;
    const maxScroll = Math.max(page.height - page.viewport, 1);
    const progress = THREE.MathUtils.clamp(scroll / maxScroll, 0, 1);
    velocity = damp(
      velocity,
      (scroll - lastScroll) / Math.max(delta, 0.008),
      4,
      delta,
    );
    lastScroll = scroll;

    // The canvas stays inside the document so it never adds scroll height.
    const top = scroll - page.viewport * OVERSCAN;
    canvas.style.transform = `translate3d(0, ${top}px, 0)`;

    // The light leads the reading position, reaching the end with the page.
    const goal = map.at(scroll + page.viewport * (0.42 + progress * 0.22));
    const end = progress > 0.985 ? map.total : goal;
    charge = reduceMotion ? end : damp(charge, end, 6, delta);
    const arrived = charge > map.total - 60 ? 1 : 0;
    power = reduceMotion ? arrived : damp(power, arrived, 1.6, delta);

    pointer.x = damp(pointer.x, pointerTarget.x, 5, delta);
    pointer.y = damp(pointer.y, pointerTarget.y, 5, delta);

    // Where the viewer stands: follows the pointer, sways along the journey
    // and is dragged by fast scrolling.
    const reach = Math.min(page.width * 0.2, 260);
    if (reduceMotion) {
      eye.set(-reach * 0.5, 0);
    } else {
      eye.x = pointer.x * reach + Math.sin(scroll / 900) * reach * 0.6;
      eye.y =
        pointer.y * 120 - THREE.MathUtils.clamp(velocity * 0.07, -190, 190);
    }

    const distance = Math.max(page.width * 0.72, 760);
    const centreX = page.width / 2;
    const centreY = -(top + canvasHeight / 2);
    const near = 60;
    const scale = near / distance;
    camera.position.set(centreX + eye.x, centreY + eye.y, distance);
    camera.updateMatrixWorld();
    camera.projectionMatrix.makePerspective(
      (-centreX - eye.x) * scale,
      (centreX - eye.x) * scale,
      (canvasHeight / 2 - eye.y) * scale,
      (-canvasHeight / 2 - eye.y) * scale,
      near,
      distance + 900,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    const [headX, headY] = map.point(charge);
    shared.uTime.value = time;
    shared.uPower.value = power;
    shared.uHead.value.set(headX, -headY);
    pointerPage.set(pointerPixels.x, pointerPixels.y + scroll);
    shared.uPointer.value.set(pointerPage.x, -pointerPage.y);
    spark.position.set(headX, -headY, 110);

    view.set(centreX, centreY, page.width + 4, canvasHeight + 4);
    board.update(charge, map, view);

    const frame: Frame = {
      time,
      delta,
      pointer,
      pointerPage,
      scroll,
      power,
      still: reduceMotion,
    };
    for (const [name, piece] of entries) {
      const rect = page.slots[name];
      if (!rect) continue;
      const offset = Math.abs(rect.y - (scroll + page.viewport / 2));
      const inReach = offset < page.viewport * 0.75 + rect.h;
      piece.object.visible = inReach;
      if (inReach) piece.update(frame);
    }

    if (pointerMoved || pickedGroup >= 0) {
      pickSkill();
      pointerMoved = false;
    }
    renderer.render(scene, camera);
    if (!reduceMotion) watchSpeed(elapsed);
  }

  let lastState = "";
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    // With reduced motion nothing moves by itself, so only draw on change.
    const state = `${bus.job}/${bus.skillGroup}`;
    if (state !== lastState) dirty = true;
    lastState = state;
    if (
      reduceMotion &&
      !dirty &&
      !pointerMoved &&
      window.scrollY === lastScroll
    ) {
      return;
    }
    dirty = false;
    draw(now);
  }

  function start() {
    if (running || document.hidden) return;
    running = true;
    lastTime = performance.now();
    lastScroll = window.scrollY;
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }
  function onVisibility() {
    if (document.hidden) stop();
    else start();
  }

  relayout();

  let relayoutFrame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(relayoutFrame);
    relayoutFrame = requestAnimationFrame(relayout);
  });
  observer.observe(document.body);
  observer.observe(layer);
  const onResize = () => relayout();
  window.addEventListener("resize", onResize);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);

  // Draw every object once while the canvas is still hidden. Otherwise each
  // one compiles its shaders and uploads its geometry the moment it scrolls
  // into view, and that frame stutters.
  draw(performance.now());
  const culled: THREE.Object3D[] = [];
  scene.traverse((node) => {
    if (node.frustumCulled) culled.push(node);
    node.frustumCulled = false;
  });
  for (const [name, piece] of entries) {
    if (page.slots[name]) piece.object.visible = true;
  }
  await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);
  culled.forEach((node) => (node.frustumCulled = true));
  draw(performance.now());
  start();

  return {
    dispose() {
      stop();
      cancelAnimationFrame(relayoutFrame);
      observer.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("visibilitychange", onVisibility);
      scene.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.LineSegments) {
          node.geometry.dispose();
          const materials = Array.isArray(node.material)
            ? node.material
            : [node.material];
          materials.forEach((material) => material.dispose());
        }
      });
      photo.dispose();
      iconTexture.dispose();
      scene.environment?.dispose();
      renderer.dispose();
    },
  };
}

export type World = Awaited<ReturnType<typeof createWorld>>;
