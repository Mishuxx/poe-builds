export function formatChaos(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (v >= 10000) return `${(v / 1000).toFixed(0)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  if (v >= 100) return v.toFixed(0);
  if (v >= 10) return v.toFixed(1);
  return v.toFixed(2).replace(/\.?0+$/, "") || "0";
}

export function formatDivine(chaos: number | null | undefined, divineChaos: number | null): string {
  if (!chaos || !divineChaos) return "—";
  const d = chaos / divineChaos;
  if (d >= 100) return d.toFixed(0);
  if (d >= 10) return d.toFixed(1);
  return d.toFixed(2);
}

export function timeAgo(ts: number, lang: "es" | "en"): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  if (s < 60) return rtf.format(-s, "second");
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  return rtf.format(-Math.round(s / 3600), "hour");
}

export function tradeUrl(league: string, name: string, baseType?: string) {
  const query: Record<string, unknown> = { query: { status: { option: "securable" }, name, ...(baseType ? { type: baseType } : {}) } };
  return `https://www.pathofexile.com/trade/search/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(query))}`;
}

export function gemTradeUrl(league: string, name: string) {
  const query = { query: { status: { option: "securable" }, type: name } };
  return `https://www.pathofexile.com/trade/search/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(query))}`;
}

export function profileUrl(account: string, character?: string) {
  const acc = encodeURIComponent(account.replace("#", "-"));
  return `https://www.pathofexile.com/account/view-profile/${acc}/characters${character ? `?characterName=${encodeURIComponent(character)}` : ""}`;
}
