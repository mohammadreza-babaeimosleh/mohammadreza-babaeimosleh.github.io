"use client";

import type { PointerEvent } from "react";
import { GLOBE_LOCATIONS } from "@/lib/globeLocations";
import { bus } from "@/scene/bus";
import LocationGlobe from "./LocationGlobe";
import SceneSlot from "./SceneSlot";

/** Drag surface for the 3D globe; letting go hands it back to its own spin. */
export default function GlobeSlot() {
  function move(event: PointerEvent) {
    if (!bus.drag.active) return;
    bus.drag.x += event.movementX;
    bus.drag.y += event.movementY;
  }
  function release() {
    bus.drag.active = false;
  }

  return (
    <div
      className="cursor-grab touch-pan-y active:cursor-grabbing"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        bus.drag.active = true;
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <SceneSlot name="globe" className="aspect-square w-full">
        <LocationGlobe locations={GLOBE_LOCATIONS} />
      </SceneSlot>
    </div>
  );
}
