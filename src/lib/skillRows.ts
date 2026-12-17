import type { ComponentType } from "react";
import {
  Layers,
  Sparkles,
  MessageSquareText,
  AudioWaveform,
  TrendingUp,
  Cpu,
  HeartPulse,
} from "lucide-react";
import {
  SiPython,
  SiTypescript,
  SiNextdotjs,
  SiReact,
  SiGnubash,
  SiLangchain,
  SiPytorch,
  SiGooglecloud,
  SiDocker,
  SiKubernetes,
  SiApachekafka,
  SiPostgresql,
} from "react-icons/si";
import { FaAws } from "react-icons/fa6";
import { SKILL_GROUP_COLORS } from "./skillGroups";

type IconType = ComponentType<{ className?: string }>;

export type SkillRow = {
  group: string;
  color: string;
  items: { label: string; Icon: IconType }[];
};

/** One row of keys per skill group, shared by the 3D keypad and its flat fallback. */
export const SKILL_ROWS: SkillRow[] = [
  {
    group: "Languages",
    color: SKILL_GROUP_COLORS["Languages"],
    items: [
      { label: "Python", Icon: SiPython },
      { label: "TypeScript", Icon: SiTypescript },
      { label: "Next.js", Icon: SiNextdotjs },
      { label: "React", Icon: SiReact },
      { label: "Bash", Icon: SiGnubash },
    ],
  },
  {
    group: "AI & ML",
    color: SKILL_GROUP_COLORS["AI & ML"],
    items: [
      { label: "LangChain", Icon: SiLangchain },
      { label: "LlamaIndex", Icon: Layers },
      { label: "RAG", Icon: Sparkles },
      { label: "PyTorch", Icon: SiPytorch },
      { label: "Prompt Engineering", Icon: MessageSquareText },
    ],
  },
  {
    group: "Infrastructure",
    color: SKILL_GROUP_COLORS["Infrastructure"],
    items: [
      { label: "GCP", Icon: SiGooglecloud },
      { label: "AWS", Icon: FaAws },
      { label: "Docker", Icon: SiDocker },
      { label: "Kubernetes", Icon: SiKubernetes },
      { label: "Kafka", Icon: SiApachekafka },
      { label: "PostgreSQL", Icon: SiPostgresql },
    ],
  },
  {
    group: "Signal & Embedded",
    color: SKILL_GROUP_COLORS["Signal & Embedded"],
    items: [
      { label: "Signal Processing", Icon: AudioWaveform },
      { label: "Time-Series Analysis", Icon: TrendingUp },
      { label: "Embedded / IoT", Icon: Cpu },
      { label: "Biomedical Signals", Icon: HeartPulse },
    ],
  },
];
