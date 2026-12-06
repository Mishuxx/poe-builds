"use client";

import { useApp } from "@/components/AppProvider";

const SOURCES = {
  es: [
    {
      name: "GGG — Ladder oficial",
      url: "https://www.pathofexile.com/ladders",
      use: "Distribución de ascendencias, niveles y top personajes (hasta el top 2000). Caché de 15 min.",
      note: "API pública de Grinding Gear Games. Solo incluye clase/nivel, no skills ni equipo.",
    },
    {
      name: "poe.ninja — API de economía",
      url: "https://poe.ninja",
      use: "Precios de únicos, gemas y valor del Divine Orb. Caché de 20 min.",
      note: "poe.ninja solo permite el uso de terceros de sus endpoints de economía. Sus endpoints de builds/perfiles son internos, así que para skills, keystones y uniques por build la app enlaza directamente a poe.ninja/builds.",
    },
    {
      name: "poe.watch",
      url: "https://poe.watch",
      use: "Segunda fuente de precios (media, volumen diario, tendencia 7 días) para comparar con poe.ninja. Caché de 20 min.",
      note: "Los precios marcados con * tienen baja confianza (pocos listados).",
    },
    {
      name: "Trade oficial",
      url: "https://www.pathofexile.com/trade",
      use: "Cada ítem tiene un enlace ↗ a una búsqueda en el trade oficial.",
      note: "",
    },
  ],
  en: [
    {
      name: "GGG — Official ladder",
      url: "https://www.pathofexile.com/ladders",
      use: "Ascendancy distribution, levels and top characters (up to top 2000). 15 min cache.",
      note: "Grinding Gear Games public API. Only exposes class/level, not skills or gear.",
    },
    {
      name: "poe.ninja — Economy API",
      url: "https://poe.ninja",
      use: "Unique, gem and Divine Orb prices. 20 min cache.",
      note: "poe.ninja only allows third-party use of its economy endpoints. Builds/profile endpoints are internal, so for skills, keystones and per-build uniques the app links straight to poe.ninja/builds.",
    },
    {
      name: "poe.watch",
      url: "https://poe.watch",
      use: "Second price source (mean, daily volume, 7-day trend) to compare against poe.ninja. 20 min cache.",
      note: "Prices marked with * are low confidence (few listings).",
    },
    {
      name: "Official trade",
      url: "https://www.pathofexile.com/trade",
      use: "Every item has a ↗ link to an official trade search.",
      note: "",
    },
  ],
};

export default function SourcesPage() {
  const { t, lang } = useApp();
  return (
    <div className="space-y-4 max-w-3xl">
      <h1 className="title-serif text-3xl text-gold-bright">{t("sourcesTitle")}</h1>
      {SOURCES[lang].map((s) => (
        <div key={s.name} className="panel p-4">
          <a href={s.url} target="_blank" rel="noreferrer" className="title-serif text-lg text-gold hover:text-gold-bright">
            {s.name} ↗
          </a>
          <p className="text-sm mt-1">{s.use}</p>
          {s.note && <p className="text-xs text-muted mt-1">{s.note}</p>}
        </div>
      ))}
    </div>
  );
}
