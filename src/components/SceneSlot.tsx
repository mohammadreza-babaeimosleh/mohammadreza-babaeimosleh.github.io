"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import {
  getSceneStatus,
  subscribeSceneStatus,
  type SceneStatus,
  type SlotName,
} from "@/scene/bus";

export function useSceneStatus(): SceneStatus {
  return useSyncExternalStore(
    subscribeSceneStatus,
    getSceneStatus,
    () => "pending",
  );
}

/** Renders its children only when the 3D scene could not start. */
export function SceneFallback({ children }: { children: ReactNode }) {
  return useSceneStatus() === "failed" ? children : null;
}

/**
 * An empty box in the page that a 3D object is placed into. The scene finds it
 * by name and measures it, so layout stays in CSS. The object is decorative;
 * the text around it carries the content.
 */
export default function SceneSlot({
  name,
  className = "",
  children,
}: {
  name: SlotName;
  className?: string;
  /** Flat version, shown only where WebGL is unavailable. */
  children?: ReactNode;
}) {
  return (
    <div data-slot={name} aria-hidden className={`relative ${className}`}>
      <SceneFallback>{children}</SceneFallback>
    </div>
  );
}
