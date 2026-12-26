import { SCENES } from "@/components/examples/scenes.generated";
import { defaultPresets } from "@/utils/theme-presets";

const STATS = [
  { value: String(Object.keys(defaultPresets).length), label: "套内置预设" },
  { value: String(SCENES.length), label: "个场景契约" },
  { value: "3", label: "项主题校验" },
  { value: "0", label: "CLI 运行时依赖" },
];

export function ProofStrip() {
  return (
    <section className="border-y-[length:var(--border-width)] border-border/40 bg-muted/20">
      <div className="container mx-auto grid gap-6 px-4 py-8 sm:grid-cols-2 md:px-6 lg:grid-cols-4">
        {STATS.map((stat) => (
          <div key={stat.label} className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight tabular-nums">{stat.value}</span>
            <span className="text-muted-foreground text-sm">{stat.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
