"use client";

import { useEffect, useRef } from "react";
import { SKILL_ROWS } from "@/lib/skillRows";
import { bus, setSceneStatus } from "@/scene/bus";
import { useSceneStatus } from "./SceneSlot";

function supportsWebGL() {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

/**
 * The 3D world behind the page. three.js is loaded after the page is usable;
 * if it cannot start, the flat versions of each section are shown instead.
 */
export default function SceneCanvas() {
  const layerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const iconsRef = useRef<HTMLDivElement>(null);
  const status = useSceneStatus();

  useEffect(() => {
    const layer = layerRef.current;
    const canvas = canvasRef.current;
    const icons = iconsRef.current;
    if (!layer || !canvas || !icons) return;

    let cancelled = false;
    let dispose = () => {};

    async function start() {
      if (!supportsWebGL()) {
        setSceneStatus("failed");
        return;
      }
      try {
        const { createWorld } = await import("@/scene/world");
        await document.fonts.ready;
        if (cancelled) return;
        const world = await createWorld({
          layer: layer!,
          canvas: canvas!,
          icons: icons!,
          photo: "/mohammad-photo.jpg",
          reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches,
        });
        if (cancelled) {
          world.dispose();
          return;
        }
        dispose = world.dispose;
        setSceneStatus("ready");
      } catch (error) {
        console.error("The 3D scene could not start", error);
        if (!cancelled) setSceneStatus("failed");
      }
    }
    void start();

    const onLost = () => setSceneStatus("failed");
    canvas.addEventListener("webglcontextlost", onLost);

    // Pointing at a skill group in the list lights its row of keys.
    const onOver = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const group = target?.closest<HTMLElement>("[data-skill-group]");
      const scope = target?.closest<HTMLElement>(".skills-scope");
      if (scope?.dataset.picked) return;
      bus.skillGroup = group ? Number(group.dataset.skillGroup) : -1;
    };
    window.addEventListener("pointerover", onOver, { passive: true });

    return () => {
      cancelled = true;
      dispose();
      canvas.removeEventListener("webglcontextlost", onLost);
      window.removeEventListener("pointerover", onOver);
    };
  }, []);

  return (
    <div aria-hidden>
      <div ref={layerRef} className="scene-layer">
        <canvas
          key="scene"
          ref={canvasRef}
          className={`scene-canvas ${status === "ready" ? "is-ready" : ""}`}
        />
      </div>
      {/* Source artwork for the skill keys. */}
      <div ref={iconsRef} hidden>
        {SKILL_ROWS.flatMap((row) =>
          row.items.map(({ label, Icon }) => (
            <span key={label} data-icon={label}>
              <Icon />
            </span>
          )),
        )}
      </div>
    </div>
  );
}
