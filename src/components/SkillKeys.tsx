import { SKILL_ROWS } from "@/lib/skillRows";

/** Flat version of the 3D keypad, for browsers without WebGL. */
export default function SkillKeys() {
  return (
    <div className="grid h-full content-center gap-2">
      {SKILL_ROWS.map((row) => (
        <div key={row.group} className="flex gap-2">
          {row.items.map(({ label, Icon }) => (
            <span
              key={label}
              title={label}
              className="flex h-14 flex-1 items-center justify-center border border-border bg-card"
              style={{ color: row.color }}
            >
              <Icon className="h-5 w-5" />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
