"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { Change, ErrorBox, Loading } from "./ui";
import { formatChaos, formatDivine, gemTradeUrl, timeAgo, tradeUrl } from "@/lib/format";
import type { DictKey } from "@/lib/i18n";

type SourcePrice = { chaos: number; divine: number; listings: number; change: number | null; lowConfidence?: boolean };
type Row = {
  key: string;
  name: string;
  baseType?: string;
  variant?: string;
  icon?: string;
  links?: number;
  gemLevel?: number;
  gemQuality?: number;
  corrupted?: boolean;
  ninja?: SourcePrice;
  watch?: SourcePrice;
};
type Resp = {
  rows: Row[];
  total: number;
  page: number;
  pageSize: number;
  status: { ninja: string | null; watch: string | null };
  fetchedAt: number;
};

const UNIQUE_KINDS = ["weapon", "armour", "accessory", "jewel", "flask"] as const;

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

export function PriceTable({ mode }: { mode: "unique" | "gem" }) {
  const { t, lang, league, priceLeague, divineChaos, addToList } = useApp();
  const [kind, setKind] = useState<string>(mode === "gem" ? "gem" : "weapon");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [sort, setSort] = useState("price");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);
  const [both, setBoth] = useState(false);
  const [minListings, setMinListings] = useState(mode === "gem" ? 5 : 0);
  const [links, setLinks] = useState("any");
  const [gemLevel, setGemLevel] = useState("");
  const [corrupted, setCorrupted] = useState("any");
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => setPage(0), [kind, dq, sort, dir, both, minListings, links, gemLevel, corrupted, priceLeague]);

  const load = useCallback(() => {
    if (!priceLeague) return;
    const p = new URLSearchParams({
      league: priceLeague,
      kind,
      q: dq,
      sort,
      dir,
      page: String(page),
      pageSize: "50",
      minListings: String(minListings),
      both: both ? "1" : "0",
    });
    if (mode === "gem") {
      if (gemLevel) p.set("gemLevel", gemLevel);
      p.set("corrupted", corrupted);
    } else p.set("links", links);
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    fetch(`/api/prices?${p}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setData(d);
      })
      .catch((e) => e.name !== "AbortError" && setError(String(e.message ?? e)))
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [priceLeague, kind, dq, sort, dir, page, minListings, both, mode, gemLevel, corrupted, links]);

  useEffect(load, [load]);

  const toggleSort = (s: string) => {
    if (sort === s) setDir(dir === "desc" ? "asc" : "desc");
    else {
      setSort(s);
      setDir(s === "name" ? "asc" : "desc");
    }
  };
  const arrow = (s: string) => (sort === s ? (dir === "desc" ? " ▾" : " ▴") : "");

  const label = (r: Row) => {
    if (mode === "gem") return `${r.gemLevel ?? "?"}/${r.gemQuality ?? 0}${r.corrupted ? "c" : ""}`;
    return [r.variant, r.links ? `${r.links}L` : null].filter(Boolean).join(" · ");
  };

  const add = (r: Row) => {
    const chaos = r.ninja?.chaos ?? r.watch?.chaos ?? 0;
    addToList({ key: r.key, league: priceLeague!, name: r.name, label: label(r) || r.baseType, icon: r.icon, chaos });
    setAdded(r.key);
    setTimeout(() => setAdded((a) => (a === r.key ? null : a)), 1200);
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const isSsf = league && priceLeague && league !== priceLeague;

  return (
    <div className="space-y-4">
      <section>
        <h1 className="title-serif text-3xl text-gold-bright">{t(mode === "gem" ? "gemsTitle" : "uniquesTitle")}</h1>
        <p className="text-muted mt-1 text-sm max-w-3xl">{t("pricesIntro")}</p>
        {isSsf && (
          <p className="text-sm mt-2 text-gold">
            {t("ssfNoPrices")} <b>{priceLeague}</b>
          </p>
        )}
      </section>

      {mode === "unique" && (
        <div className="flex flex-wrap gap-1">
          {UNIQUE_KINDS.map((k) => (
            <button
              key={k}
              className={`btn ${kind === k ? "!border-gold !text-gold-bright" : ""}`}
              onClick={() => setKind(k)}
            >
              {t(`kind_${k}` as DictKey)}
            </button>
          ))}
        </div>
      )}

      <section className="panel p-3 flex flex-wrap items-center gap-3 text-sm">
        <input className="input w-60" placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
        {mode === "unique" ? (
          <label className="flex items-center gap-2">
            <span className="text-muted">{t("links")}</span>
            <select className="input" value={links} onChange={(e) => setLinks(e.target.value)}>
              <option value="any">{t("any")}</option>
              <option value="0">0-4L</option>
              <option value="5">5L</option>
              <option value="6">6L</option>
            </select>
          </label>
        ) : (
          <>
            <label className="flex items-center gap-2">
              <span className="text-muted">{t("gemLevelMin")}</span>
              <select className="input" value={gemLevel} onChange={(e) => setGemLevel(e.target.value)}>
                <option value="">{t("any")}</option>
                {[1, 16, 20, 21].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-muted">{t("corrupted")}</span>
              <select className="input" value={corrupted} onChange={(e) => setCorrupted(e.target.value)}>
                <option value="any">{t("any")}</option>
                <option value="yes">{t("yes")}</option>
                <option value="no">{t("no")}</option>
              </select>
            </label>
          </>
        )}
        <label className="flex items-center gap-2">
          <span className="text-muted">{t("minListings")}</span>
          <input
            type="number"
            min={0}
            className="input w-20"
            value={minListings}
            onChange={(e) => setMinListings(Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} />
          {t("bothSources")}
        </label>
        {data && (
          <span className="ml-auto text-xs text-muted">
            {data.total.toLocaleString(lang)} {t("results")} · {t("updated")} {timeAgo(data.fetchedAt, lang)}
          </span>
        )}
      </section>

      {data && (data.status.ninja || data.status.watch) && (
        <div className="text-xs text-down">
          {data.status.ninja && <div>poe.ninja {t("sourceDown")}: {data.status.ninja}</div>}
          {data.status.watch && <div>poe.watch {t("sourceDown")}: {data.status.watch}</div>}
        </div>
      )}

      {error && <ErrorBox message={error} onRetry={load} />}
      {!error && !data && <Loading />}

      {data && (
        <section className={`panel overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
          <table className="tbl">
            <thead>
              <tr>
                <th className="cursor-pointer select-none" onClick={() => toggleSort("name")}>
                  {t(mode === "gem" ? "gem" : "item")}
                  {arrow("name")}
                </th>
                <th className="num cursor-pointer select-none" onClick={() => toggleSort("ninja")}>
                  poe.ninja{arrow("ninja")}
                </th>
                <th className="num">{t("change7d")}</th>
                <th className="num cursor-pointer select-none" onClick={() => toggleSort("watch")}>
                  poe.watch{arrow("watch")}
                </th>
                <th className="num">{t("change7d")}</th>
                <th className="num cursor-pointer select-none" onClick={() => toggleSort("diff")}>
                  {t("diff")}
                  {arrow("diff")}
                </th>
                <th className="num cursor-pointer select-none" onClick={() => toggleSort("listings")}>
                  {t("listings")}
                  {arrow("listings")}
                </th>
                <th className="num">{t("divine")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="text-center text-muted py-8">
                    {t("noResults")}
                  </td>
                </tr>
              )}
              {data.rows.map((r) => {
                const diff =
                  r.ninja && r.watch && r.ninja.chaos ? ((r.watch.chaos - r.ninja.chaos) / r.ninja.chaos) * 100 : null;
                const chaos = r.ninja?.chaos ?? r.watch?.chaos;
                return (
                  <tr key={r.key}>
                    <td>
                      <div className="flex items-center gap-3">
                        {r.icon ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={r.icon} alt="" loading="lazy" className="w-8 h-8 object-contain shrink-0" />
                        ) : (
                          <span className="w-8 h-8 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className={mode === "gem" ? "text-gem" : "text-unique"}>{r.name}</div>
                          <div className="text-xs text-muted truncate max-w-xs">
                            {[r.baseType, label(r)].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="num">{r.ninja ? `${formatChaos(r.ninja.chaos)}c` : <span className="text-muted">—</span>}</td>
                    <td className="num text-xs">
                      <Change v={r.ninja?.change} />
                    </td>
                    <td className="num">
                      {r.watch ? (
                        <span title={r.watch.lowConfidence ? t("lowConf") : undefined} className={r.watch.lowConfidence ? "text-muted" : ""}>
                          {formatChaos(r.watch.chaos)}c{r.watch.lowConfidence ? "*" : ""}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="num text-xs">
                      <Change v={r.watch?.change} />
                    </td>
                    <td className="num text-xs">
                      {diff === null ? (
                        <span className="text-muted">—</span>
                      ) : (
                        <span className={Math.abs(diff) > 30 ? "text-gold" : "text-muted"}>
                          {diff > 0 ? "+" : ""}
                          {diff.toFixed(0)}%
                        </span>
                      )}
                    </td>
                    <td className="num text-muted">{Math.max(r.ninja?.listings ?? 0, r.watch?.listings ?? 0)}</td>
                    <td className="num">{formatDivine(chaos, divineChaos)}</td>
                    <td className="num">
                      <div className="flex gap-1 justify-end">
                        <a
                          className="btn text-xs"
                          href={mode === "gem" ? gemTradeUrl(priceLeague!, r.name) : tradeUrl(priceLeague!, r.name, r.baseType)}
                          target="_blank"
                          rel="noreferrer"
                          title={t("trade")}
                        >
                          ↗
                        </a>
                        <button className="btn text-xs w-8" onClick={() => add(r)} title={t("addToList")} aria-label={t("addToList")}>
                          {added === r.key ? "✓" : "+"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex items-center justify-between p-3 text-sm">
            <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>
              ← {t("prev")}
            </button>
            <span className="text-muted">
              {t("page")} {page + 1} {t("of")} {pages}
            </span>
            <button className="btn" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
              {t("next")} →
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
