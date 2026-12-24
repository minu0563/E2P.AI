import type { Dictionary } from "@/lib/i18n/dictionaries/ko";
import { fmt } from "@/lib/i18n/format";

/** 결과 아래 "어디에 쓰나요": 모델별로 쓸 수 있는 도구와 붙여 넣는 순서 (외부 링크, 제휴 아님) */
export function UseGuide({ profileId, model, t, open = false }: { profileId: string; model: string; t: Dictionary["result"]["useGuide"]; open?: boolean }) {
  const g = t.models[profileId];
  if (!g) return null;
  return (
    <details open={open} className="group border-t border-border pt-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {t.title}
        <span aria-hidden className="text-lg leading-none font-normal text-faint transition group-open:rotate-45">+</span>
      </summary>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">{fmt(t.intro, { model })}</p>
      <ol className="mt-3 space-y-1.5 text-[13px] leading-relaxed">
        {g.steps.map((s, i) => (
          <li key={s} className="flex gap-2.5">
            <span aria-hidden className="font-mono text-accent">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
      <ul className="mt-3 flex flex-col gap-2">
        {g.tools.map((tool) => (
          <li key={tool.href}>
            <a
              href={tool.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2.5 text-[13px] transition hover:border-accent"
            >
              <span>
                <b className="font-semibold">{tool.name}</b>
                <span className="ml-2 text-muted">{tool.note}</span>
              </span>
              <span className="shrink-0 font-mono text-xs text-accent">{t.open} ↗</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-faint">{t.cost}</p>
    </details>
  );
}
