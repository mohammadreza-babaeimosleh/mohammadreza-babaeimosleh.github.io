import type { CSSProperties } from "react";
import Reveal from "./Reveal";
import SceneSlot from "./SceneSlot";
import SkillKeys from "./SkillKeys";
import { SKILL_GROUP_COLORS, SKILL_GROUPS } from "@/lib/skillGroups";

const SKILLS: { group: string; items: string[] }[] = [
  {
    group: "Languages",
    items: [
      "Python (Expert)",
      "TypeScript / JavaScript",
      "Node.js, Next.js, React",
      "C / C++",
      "Bash",
    ],
  },
  {
    group: "AI & ML",
    items: [
      "LangChain / LangGraph",
      "LlamaIndex",
      "RAG Architectures",
      "PyTorch",
      "Prompt Engineering",
    ],
  },
  {
    group: "Infrastructure",
    items: [
      "GCP",
      "AWS",
      "Docker",
      "Kubernetes",
      "Kafka",
      "PostgreSQL",
      "MongoDB",
      "Redis",
    ],
  },
  {
    group: "Signal & Embedded",
    items: [
      "Signal Processing",
      "Time-Series Analysis",
      "Embedded and IOT Systems",
      "Sound Processing",
      "Biomedical Signals",
    ],
  },
];

export default function About() {
  return (
    <section id="about" className="border-b border-border">
      <div className="mx-auto max-w-6xl px-6 py-20 md:py-28">
        <Reveal>
          <p className="font-mono text-xs uppercase tracking-widest text-accent">
            01 — About
          </p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Software Engineering{" "}
            <span className="text-muted-foreground">/</span> AI/ML Engineering{" "}
            <span className="text-muted-foreground">/</span> Signal Processing{" "}
            <span className="text-muted-foreground">/</span> Applied Research
          </h2>
        </Reveal>

        <div className="skills-scope mt-10 grid gap-12 md:grid-cols-[1.1fr_1fr]">
          <Reveal delay={100}>
            <div className="space-y-5 text-muted-foreground">
              <p>
                I&rsquo;m a Master&rsquo;s student at{" "}
                <span className="text-foreground">
                  Institut Polytechnique de Paris
                </span>
                , specializing in Machine Learning, Communications &amp;
                Security, with 3+ years of professional experience spanning AI
                engineering, full-stack development, and signal &amp;
                information processing.
              </p>
              <p>
                I&rsquo;ve architected LLM-powered platforms with agentic
                workflows and RAG pipelines, led teams of engineers, and shipped
                scalable backend systems on GCP and AWS. My research sits at the
                intersection of machine learning and signal processing.
              </p>
              <p>
                I care about systems that work in production, not just in a
                notebook — and I&rsquo;m currently looking for a position in
                AI/ML engineering, signal processing, or software engineering.
              </p>
            </div>

            {/* Decorative: the skills list alongside carries the same content. */}
            <div className="relative mx-auto mt-10 max-w-[560px]">
              <SceneSlot name="skills" className="aspect-[3/2] w-full">
                <SkillKeys />
              </SceneSlot>
              <span aria-hidden data-skill-label className="skill-label" />
            </div>
          </Reveal>

          <Reveal delay={200}>
            <div className="grid gap-6 sm:grid-cols-2">
              {SKILLS.map((group) => (
                <div
                  key={group.group}
                  data-skill-group={SKILL_GROUPS.indexOf(group.group)}
                  className="skill-group"
                  style={
                    {
                      "--chip-color": SKILL_GROUP_COLORS[group.group],
                    } as CSSProperties
                  }
                >
                  <h3 className="skill-group-title flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest">
                    <span aria-hidden className="skill-group-marker" />
                    {group.group}
                  </h3>
                  <ul className="mt-3 space-y-2">
                    {group.items.map((item) => (
                      <li
                        key={item}
                        className="border-b border-border pb-2 text-sm text-foreground"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
