/**
 * Small shared state between the React page and the three.js scene. The scene
 * reads it once per frame, so plain mutable fields are enough; only the load
 * status needs to notify React.
 */
export type SceneStatus = "pending" | "ready" | "failed";

export const SLOT_NAMES = [
  "portrait",
  "skills",
  "city",
  "tryon",
  "gait",
  "bytes",
  "globe",
  "terminal",
] as const;

export type SlotName = (typeof SLOT_NAMES)[number];

export const bus = {
  /** Career milestone the globe should face (index into GLOBE_LOCATIONS). */
  job: 3,
  /** Skill group lit by the list or the keypad; -1 when none. */
  skillGroup: -1,
  /** When a milestone was last picked by hand, so the globe can turn to it. */
  jobPickedAt: -Infinity,
  /** Globe drag since the last frame, in pixels. */
  drag: { x: 0, y: 0, active: false },
};

/** Records a milestone picked by hand, as opposed to the autoplay moving on. */
export function pickJob(index: number) {
  bus.job = index;
  bus.jobPickedAt = performance.now();
}

let status: SceneStatus = "pending";
const listeners = new Set<() => void>();

export function getSceneStatus() {
  return status;
}

export function setSceneStatus(next: SceneStatus) {
  if (next === status) return;
  status = next;
  listeners.forEach((listener) => listener());
}

export function subscribeSceneStatus(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
