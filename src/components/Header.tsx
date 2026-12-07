"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./AppProvider";
import { formatChaos } from "@/lib/format";

export function Header() {
  const { t, lang, setLang, leagues, league, setLeague, divineChaos, list, priceLeague } = useApp();
  const path = usePathname();
  if (path.startsWith("/overlay")) return null;
  const nav = [
    { href: "/", label: t("navMeta") },
    { href: "/uniques", label: t("navUniques") },
    { href: "/gems", label: t("navGems") },
    { href: "/calculator", label: t("navCalc") },
    { href: "/list", label: `${t("navList")}${list.length ? ` (${list.length})` : ""}` },
    { href: "/sources", label: t("navSources") },
  ];

  return (
    <header className="border-b border-line bg-panel/80 backdrop-blur sticky top-0 z-20">
      <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="title-serif text-xl text-gold-bright">{t("appName")}</span>
          <span className="hidden md:inline text-xs text-muted">{t("tagline")}</span>
        </Link>

        <nav className="flex flex-wrap gap-1 text-sm">
          {nav.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  active ? "bg-panel2 text-gold-bright border border-line" : "text-muted hover:text-text"
                }`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3 text-sm">
          {divineChaos !== null && (
            <span className="text-muted hidden sm:inline" title={priceLeague ?? ""}>
              1 {t("divine")} ≈ <span className="text-gold">{formatChaos(divineChaos)}c</span>
            </span>
          )}
          <label className="flex items-center gap-2">
            <span className="text-muted">{t("league")}</span>
            <select
              className="input"
              value={league ?? ""}
              onChange={(e) => setLeague(e.target.value)}
              disabled={leagues.length === 0}
            >
              {leagues.length === 0 && <option>{t("loading")}</option>}
              {leagues.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.id}
                </option>
              ))}
            </select>
          </label>
          <div className="flex rounded-md border border-line overflow-hidden" role="group" aria-label="Language">
            {(["es", "en"] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={`px-2 py-1 text-xs uppercase ${lang === l ? "bg-gold text-bg font-semibold" : "text-muted hover:text-text"}`}
                aria-pressed={lang === l}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}
