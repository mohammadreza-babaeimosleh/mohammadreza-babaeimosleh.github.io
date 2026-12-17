"use client";

import Image from "next/image";
import GlitchImage from "./GlitchImage";
import { SceneFallback, useSceneStatus } from "./SceneSlot";

/**
 * The portrait. Once the 3D scene is running, its wall of photo tiles takes
 * over and this copy fades out; it stays in the page for its alt text and
 * as the version people see while the scene loads.
 */
export default function HeroPortrait() {
  const ready = useSceneStatus() === "ready";
  return (
    <div
      data-slot="portrait"
      className="relative mx-auto aspect-[4/5] w-[76%] max-w-[300px] md:mr-8 md:w-full"
    >
      <div
        className={`absolute inset-0 transition-opacity duration-500 ${
          ready ? "opacity-0" : "opacity-100"
        }`}
      >
        <Image
          src="/mohammad-photo.jpg"
          alt="Portrait of Mohammad Reza Babaei Mosleh"
          fill
          sizes="(min-width: 768px) 300px, 80vw"
          className="object-cover"
          priority
        />
        <SceneFallback>
          <GlitchImage src="/mohammad-photo.jpg" />
        </SceneFallback>
      </div>
    </div>
  );
}
