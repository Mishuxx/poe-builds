"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { ErrorBox, Loading, Stat } from "@/components/ui";
import { BASE_CLASSES, BASE_COLORS, baseClassOf, type BaseClass } from "@/lib/classes";
import { profileUrl, timeAgo } from "@/lib/format";

type Entry = {
  rank: number;
  name: string;
  level: number;
  cls: string;
  xp: number;
  dead: boolean;
  public: boolean;
  account: string;
  twitch?: string;
};
type Ladder = { total: number; entries: Entry[]; fetchedAt: number };

const DEPTHS = [200, 500, 1000, 2000];

export default function MetaPage() {
  const { t, league, lang } = useApp();
  const [depth, setDepth] = useState(1000);
  const [data, setData] = useState<Ladder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aliveOnly, setAliveOnly] = useState(false);
  const [publicOnly, setPublicOnly] = useState(false);
  const [minLevel, setMinLevel] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!league) return;
    setData(null);
    setError(null);
    fetch(`/api/ladder?league=${encodeURIComponent(league)}&depth=${depth}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setData(d);
      })
      .catch((e) => setError(String(e.message ?? e)));
  }, [league, depth]);

  useEffect(load, [load]);
  useEffect(() => setSelected(null), [league]);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.entries.filter(
      (e) => (!aliveOnly || !e.dead) && (!publicOnly || e.public) && e.level >= minLevel,
    );
  }, [data, aliveOnly, publicOnly, minLevel]);

  const stats = useMemo(() => {
    const byClass = new Map<string, { cls: string; base: BaseClass; n: number; lvl: number; l100: number; dead: number }>();
    const byBase = new Map<BaseClass, number>();
    let lvlSum = 0;
    let l100 = 0;
    for (const e of filtered) {
      const base = baseClassOf(e.cls);
      const c = byClass.get(e.cls) ?? { cls: e.cls, base, n: 0, lvl: 0, l100: 0, dead: 0 };
      c.n++;
      c.lvl += e.level;
      if (e.level === 100) c.l100++;
      if (e.dead) c.dead++;
      byClass.set(e.cls, c);
      byBase.set(base, (byBase.get(base) ?? 0) + 1);
      lvlSum += e.level;
      if (e.level === 100) l100++;
    }
    const classes = [...byClass.values()].sort((a, b) => b.n - a.n);
    const bases = [...BASE_CLASSES, "Other" as const]
      .map((b) => ({ base: b, n: byBase.get(b) ?? 0 }))
      .filter((b) => b.n > 0)
      .sort((a, b) => b.n - a.n);
    return {
      classes,
      bases,
      avgLevel: filtered.length ? lvlSum / filtered.length : 0,
      l100,
    };
  }, [filtered]);

  const n = filtered.length || 1;
  const maxShare = stats.classes[0]?.n ?? 1;
  const topChars = filtered.filter((e) => !selected || e.cls === selected).slice(0, 100);

  return (
    <div className="space-y-6">
      <section>
        <h1 className="title-serif text-3xl text-gold-bright">{t("metaTitle")}</h1>
        <p className="text-muted mt-1 max-w-3xl text-sm">{t("metaIntro")}</p>
      </section>

      <section className="panel p-3 flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <span className="text-muted">{t("sample")}</span>
          <select className="input" value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
            {DEPTHS.map((d) => (
              <option key={d} value={d}>
                {t("topN")} {d}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-muted">{t("minLevel")}</span>
          <input
            type="number"
            min={1}
            max={100}
            className="input w-20"
            value={minLevel}
            onChange={(e) => setMinLevel(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
          />
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={aliveOnly} onChange={(e) => setAliveOnly(e.target.checked)} />
          {t("aliveOnly")}
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={publicOnly} onChange={(e) => setPublicOnly(e.target.checked)} />
          {t("publicOnly")}
        </label>
        {data && (
          <span className="ml-auto text-xs text-muted">
            {t("updated")} {timeAgo(data.fetchedAt, lang)}
          </span>
        )}
      </section>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!error && !data && <Loading />}

      {data && (
        <>
          <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label={t("characters")} value={filtered.length.toLocaleString(lang)} sub={`${data.total.toLocaleString(lang)} ${t("ladderTotal")}`} />
            <Stat label={t("ascendancy")} value={stats.classes.length} sub={stats.classes[0]?.cls} />
            <Stat label={t("avgLevel")} value={stats.avgLevel.toFixed(1)} />
            <Stat label={t("lvl100")} value={stats.l100} sub={`${((stats.l100 / n) * 100).toFixed(1)}%`} />
          </section>

          <section className="panel p-4">
            <h2 className="title-serif text-lg text-gold mb-3">{t("byBase")}</h2>
            <div className="flex h-7 w-full overflow-hidden rounded">
              {stats.bases.map((b) => (
                <div
                  key={b.base}
                  style={{ width: `${(b.n / n) * 100}%`, background: BASE_COLORS[b.base] }}
                  title={`${b.base}: ${b.n} (${((b.n / n) * 100).toFixed(1)}%)`}
                  className="h-full"
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
              {stats.bases.map((b) => (
                <span key={b.base} className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: BASE_COLORS[b.base] }} />
                  {b.base} <span className="text-muted">{((b.n / n) * 100).toFixed(1)}%</span>
                </span>
              ))}
            </div>
          </section>

          <div className="grid lg:grid-cols-5 gap-6">
            <section className="panel lg:col-span-3 overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t("ascendancy")}</th>
                    <th className="w-1/3">{t("share")}</th>
                    <th className="num">{t("characters")}</th>
                    <th className="num">{t("avgLevel")}</th>
                    <th className="num">{t("lvl100")}</th>
                    <th className="num">{t("deaths")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {stats.classes.map((c) => (
                    <tr
                      key={c.cls}
                      onClick={() => setSelected(selected === c.cls ? null : c.cls)}
                      className={`cursor-pointer ${selected === c.cls ? "bg-gold/10" : ""}`}
                    >
                      <td>
                        <span className="flex items-center gap-2">
                          <span className="inline-block w-2 h-2 rounded-full" style={{ background: BASE_COLORS[c.base] }} />
                          <span className="text-text">{c.cls}</span>
                          <span className="text-xs text-muted">{c.base !== c.cls ? c.base : ""}</span>
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-panel2 rounded">
                            <div
                              className="h-2 rounded"
                              style={{ width: `${(c.n / maxShare) * 100}%`, background: BASE_COLORS[c.base] }}
                            />
                          </div>
                          <span className="tabular-nums text-xs w-12 text-right">{((c.n / n) * 100).toFixed(1)}%</span>
                        </div>
                      </td>
                      <td className="num">{c.n}</td>
                      <td className="num">{(c.lvl / c.n).toFixed(1)}</td>
                      <td className="num">{c.l100}</td>
                      <td className="num text-muted">{c.dead}</td>
                      <td className="num">
                        <a
                          href="https://poe.ninja/poe1/builds"
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs text-gold hover:text-gold-bright"
                          title={t("openNinja")}
                        >
                          poe.ninja ↗
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="panel lg:col-span-2 overflow-x-auto">
              <div className="flex items-center justify-between px-3 pt-3">
                <h2 className="title-serif text-lg text-gold">
                  {t("topChars")}
                  {selected && <span className="text-text"> · {selected}</span>}
                </h2>
                {selected && (
                  <button className="btn text-xs" onClick={() => setSelected(null)}>
                    {t("allClasses")}
                  </button>
                )}
              </div>
              <table className="tbl mt-2">
                <thead>
                  <tr>
                    <th className="num">#</th>
                    <th>{t("character")}</th>
                    <th className="num">{t("level")}</th>
                  </tr>
                </thead>
                <tbody>
                  {topChars.map((e) => (
                    <tr key={`${e.rank}-${e.name}`}>
                      <td className="num text-muted">{e.rank}</td>
                      <td>
                        <div className="flex flex-col">
                          <span className={e.dead ? "line-through text-muted" : ""}>
                            {e.public ? (
                              <a
                                href={profileUrl(e.account, e.name)}
                                target="_blank"
                                rel="noreferrer"
                                className="hover:text-gold-bright"
                              >
                                {e.name}
                              </a>
                            ) : (
                              e.name
                            )}
                          </span>
                          <span className="text-xs text-muted">
                            {e.cls} · {e.account}
                            {e.twitch && (
                              <>
                                {" · "}
                                <a href={`https://twitch.tv/${e.twitch}`} target="_blank" rel="noreferrer" className="text-[#a970ff]">
                                  twitch
                                </a>
                              </>
                            )}
                            {!e.public && ` · ${t("privateProfile")}`}
                          </span>
                        </div>
                      </td>
                      <td className="num">{e.level}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          <p className="text-xs text-muted">{t("ladderNote")}</p>
        </>
      )}
    </div>
  );
}
