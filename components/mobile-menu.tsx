"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LangSwitch } from "@/components/lang-switch";
import type { Locale } from "@/lib/i18n/config";

type Item = { href: string; label: string; desc?: string };

/** 좁은 화면(md 미만) 메뉴: 버튼 하나로 열리는 전체 화면. 도구는 크게(설명과 함께), 나머지는 작게 */
export function MobileMenu({
  tools,
  more,
  locale,
  t,
}: {
  tools: Item[];
  more: Item[];
  locale: Locale;
  t: { open: string; close: string; language: string };
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia("(min-width: 768px)");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onWide = () => wide.matches && setOpen(false);
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  const current = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? t.close : t.open}
        className="relative -mr-2.5 grid size-11 place-items-center"
      >
        <span aria-hidden className={`absolute h-[1.5px] w-5 bg-text transition-transform duration-200 ${open ? "rotate-45" : "-translate-y-[4px]"}`} />
        <span aria-hidden className={`absolute h-[1.5px] w-5 bg-text transition-transform duration-200 ${open ? "-rotate-45" : "translate-y-[4px]"}`} />
      </button>
      {open && (
        <nav id="mobile-menu" className="fixed inset-x-0 top-[57px] bottom-0 z-40 flex flex-col overflow-y-auto bg-bg px-4 pb-8">
          <ul>
            {tools.map((n) => (
              <li key={n.href} className="border-b border-border">
                <Link href={n.href} onClick={close} aria-current={current(n.href) ? "page" : undefined} className="flex items-center justify-between gap-4 py-5">
                  <span>
                    <span className={`block text-2xl font-bold tracking-tight ${current(n.href) ? "text-accent" : "text-text"}`}>{n.label}</span>
                    <span className="mt-1 block text-sm text-muted">{n.desc}</span>
                  </span>
                  <span aria-hidden className="text-lg text-faint">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <ul className="mt-4 grid grid-cols-2">
            {more.map((n) => (
              <li key={n.href}>
                <Link href={n.href} onClick={close} aria-current={current(n.href) ? "page" : undefined} className={`block py-3 font-medium ${current(n.href) ? "text-accent" : "text-text"}`}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-8">
            <LangSwitch locale={locale} label={t.language} />
          </div>
        </nav>
      )}
    </div>
  );
}
