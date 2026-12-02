import { AdRail } from "@/components/ad-slot";
import { fmt, getDictionary } from "@/lib/i18n";

export async function DocPage({
  title,
  updated,
  lead,
  rails,
  aside,
  children,
}: {
  /** 왼쪽 칸 (목차 등). 큰 화면에서만 보인다 */
  aside?: React.ReactNode;
  title: string;
  updated?: string;
  lead?: React.ReactNode;
  /** 큰 화면 양옆 세로 광고. 이 페이지의 맨 아래 광고는 media="narrow"로 둔다 */
  rails?: "both" | "right";
  children: React.ReactNode;
}) {
  const t = (await getDictionary()).doc;
  return (
    <main className="relative mx-auto w-full max-w-6xl px-4 py-12 md:py-16">
      {rails === "both" && <AdRail side="left" />}
      {rails && <AdRail side="right" />}
      <div className="grid gap-8 md:grid-cols-[180px_1fr]">
        <div className="md:pt-3">
          {updated && <p className="label">{fmt(t.updated, { date: updated })}</p>}
          {aside && <div className="md:sticky md:top-24">{aside}</div>}
        </div>
        <div className="max-w-3xl">
          <h1 className="text-4xl font-bold tracking-[-0.035em] sm:text-5xl">{title}</h1>
          {lead && <p className="mt-4 text-lg leading-relaxed text-muted">{lead}</p>}
          <article className="prose-doc mt-10">{children}</article>
        </div>
      </div>
    </main>
  );
}
