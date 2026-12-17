import { SLOT_NAMES, type SlotName } from "./bus";

/** A rectangle in page pixels: x/y is the centre, y grows downward. */
export type Rect = { x: number; y: number; w: number; h: number };
export type Point = [x: number, y: number];

export type PageLayout = {
  width: number;
  height: number;
  viewport: number;
  slots: Partial<Record<SlotName, Rect>>;
  /** Page offsets of the lines between sections. */
  seams: number[];
  /** X positions of the empty gutters beside the content column. */
  gutters: { left: number; right: number; room: number };
  footer: number;
};

/**
 * Position from offsets rather than getBoundingClientRect, so entrance and
 * tilt transforms on ancestors do not shift the 3D objects.
 */
function pageRect(el: HTMLElement): Rect {
  let left = 0;
  let top = 0;
  let node: HTMLElement | null = el;
  while (node) {
    left += node.offsetLeft;
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  return { x: left + w / 2, y: top + h / 2, w, h };
}

const CONTENT_MAX = 1152;
const CONTENT_PADDING = 24;

export function measurePage(): PageLayout {
  const width = document.documentElement.clientWidth;
  const height = document.body.offsetHeight;

  const slots: PageLayout["slots"] = {};
  for (const name of SLOT_NAMES) {
    const el = document.querySelector<HTMLElement>(`[data-slot="${name}"]`);
    if (el && el.offsetWidth > 0) slots[name] = pageRect(el);
  }

  const seams = ["about", "work", "experience", "contact"].flatMap((id) => {
    const el = document.getElementById(id);
    if (!el) return [];
    const rect = pageRect(el);
    return [rect.y - rect.h / 2];
  });

  const footerEl = document.querySelector<HTMLElement>("footer");
  const footer = footerEl
    ? pageRect(footerEl).y - footerEl.offsetHeight / 2
    : height;

  const contentLeft = Math.max((width - CONTENT_MAX) / 2, 0) + CONTENT_PADDING;
  const out = Math.min(56, contentLeft - 10);
  return {
    width,
    height,
    viewport: window.innerHeight,
    slots,
    seams,
    gutters: {
      left: contentLeft - out,
      right: width - contentLeft + out,
      room: contentLeft,
    },
    footer,
  };
}

/** Replaces the right angles of a path with 45° corners, like a PCB track. */
export function chamfer(points: Point[], size: number): Point[] {
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i - 1];
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    const before = Math.hypot(x - px, y - py);
    const after = Math.hypot(nx - x, ny - y);
    const cut = Math.min(size, before / 2, after / 2);
    if (cut < 1) {
      out.push([x, y]);
      continue;
    }
    out.push([x - ((x - px) / before) * cut, y - ((y - py) / before) * cut]);
    out.push([x + ((nx - x) / after) * cut, y + ((ny - y) / after) * cut]);
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * The journey line. It leaves the portrait, snakes down the gutters and crosses
 * the page wherever there is something to power.
 */
export function routeTrace(page: PageLayout): Point[] {
  const { slots, seams, gutters } = page;
  const { left, right } = gutters;
  const path: Point[] = [];
  let side = right;

  const down = (y: number) => {
    const last = path[path.length - 1];
    path.push([last[0], Math.max(y, last[1])]);
  };
  const across = (x: number) => {
    path.push([x, path[path.length - 1][1]]);
    side = x;
  };

  const portrait = slots.portrait;
  if (portrait) path.push([portrait.x, portrait.y], [right, portrait.y]);
  else path.push([right, 0]);

  // Cross to the skills side on the seam between the hero and About.
  if (seams[0] !== undefined) {
    down(seams[0]);
    across(left);
  }
  const skills = slots.skills;
  if (skills) {
    down(skills.y);
    path.push([skills.x, skills.y]);
    down(skills.y + skills.h / 2 + 24);
    across(left);
  }

  // Project windows, grouped into the rows they are laid out in.
  const rows: Rect[][] = [];
  for (const name of ["city", "tryon", "gait", "bytes"] as const) {
    const rect = slots[name];
    if (!rect) continue;
    const row = rows.find((r) => Math.abs(r[0].y - rect.y) < 40);
    if (row) row.push(rect);
    else rows.push([rect]);
  }
  for (const row of rows) {
    down(row[0].y + row[0].h * 0.3);
    across(side === left ? right : left);
  }

  const globe = slots.globe;
  if (globe) {
    if (seams[2] !== undefined) {
      down(seams[2]);
      if (side !== right) across(right);
    }
    down(globe.y);
    path.push([globe.x, globe.y]);
    across(right);
  }

  const terminal = slots.terminal;
  if (terminal) {
    down(terminal.y);
    path.push([terminal.x, terminal.y]);
  } else {
    down(page.footer);
    path.push([page.width / 2, page.footer]);
  }

  return path.filter(
    (point, i) =>
      i === 0 ||
      Math.hypot(point[0] - path[i - 1][0], point[1] - path[i - 1][1]) > 1,
  );
}

/**
 * Maps a scroll position to a distance along the trace. Vertical runs follow
 * the page one to one. A sideways run has no height of its own, so it borrows
 * some scroll distance from the runs around it; otherwise the light would
 * jump across the page in a single step.
 */
export function buildChargeMap(points: Point[]) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(
      lengths[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
        ),
    );
  }
  const total = lengths[lengths.length - 1];

  // Scroll weight of each run: its height, plus a share of its sideways travel.
  const weights = points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i];
    return Math.abs(y - py) + Math.abs(x - px) * 0.45;
  });
  const keys = [0];
  weights.forEach((weight) => keys.push(keys[keys.length - 1] + weight));

  // Blend that evenly weighted key with the true height of each corner, so the
  // light stays close to the content beside it.
  const span = keys[keys.length - 1] || 1;
  const y0 = points[0][1];
  const y1 = points[points.length - 1][1];
  for (let i = 0; i < keys.length; i++) {
    const even = y0 + (keys[i] / span) * (y1 - y0);
    keys[i] = even * 0.45 + points[i][1] * 0.55;
  }
  for (let i = 1; i < keys.length; i++) {
    keys[i] = Math.max(keys[i], keys[i - 1] + 0.001);
  }

  return {
    total,
    at(y: number) {
      if (y <= keys[0]) return 0;
      for (let i = 1; i < keys.length; i++) {
        if (y < keys[i]) {
          const t = (y - keys[i - 1]) / (keys[i] - keys[i - 1]);
          return lengths[i - 1] + (lengths[i] - lengths[i - 1]) * t;
        }
      }
      return total;
    },
    point(distance: number): Point {
      const d = Math.min(Math.max(distance, 0), total);
      for (let i = 1; i < lengths.length; i++) {
        if (d <= lengths[i]) {
          const t = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
          return [
            points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t,
            points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t,
          ];
        }
      }
      return points[points.length - 1];
    },
    lengths,
  };
}

export type ChargeMap = ReturnType<typeof buildChargeMap>;
