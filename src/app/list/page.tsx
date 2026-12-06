"use client";

import { useApp } from "@/components/AppProvider";
import { formatChaos, formatDivine } from "@/lib/format";

export default function ListPage() {
  const { t, list, updateQty, removeFromList, clearList, divineChaos } = useApp();
  const total = list.reduce((s, i) => s + i.chaos * i.qty, 0);

  return (
    <div className="space-y-4">
      <section>
        <h1 className="title-serif text-3xl text-gold-bright">{t("listTitle")}</h1>
        <p className="text-muted mt-1 text-sm max-w-3xl">{t("listIntro")}</p>
      </section>

      {list.length === 0 ? (
        <div className="panel p-8 text-center text-muted">{t("listEmpty")}</div>
      ) : (
        <section className="panel overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("item")}</th>
                <th>{t("addedIn")}</th>
                <th className="num">{t("qty")}</th>
                <th className="num">Chaos</th>
                <th className="num">{t("divine")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={`${i.league}-${i.key}`}>
                  <td>
                    <div className="flex items-center gap-3">
                      {i.icon ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={i.icon} alt="" className="w-8 h-8 object-contain" />
                      ) : (
                        <span className="w-8 h-8" />
                      )}
                      <div>
                        <div className="text-unique">{i.name}</div>
                        {i.label && <div className="text-xs text-muted">{i.label}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="text-muted text-xs">{i.league}</td>
                  <td className="num">
                    <input
                      type="number"
                      min={1}
                      className="input w-16 text-right"
                      value={i.qty}
                      onChange={(e) => updateQty(i.key, i.league, Number(e.target.value) || 1)}
                    />
                  </td>
                  <td className="num">{formatChaos(i.chaos * i.qty)}c</td>
                  <td className="num">{formatDivine(i.chaos * i.qty, divineChaos)}</td>
                  <td className="num">
                    <button className="btn text-xs" onClick={() => removeFromList(i.key, i.league)}>
                      {t("remove")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="font-semibold text-gold p-3">{t("total")}</td>
                <td />
                <td />
                <td className="num font-semibold text-gold-bright p-3">{formatChaos(total)}c</td>
                <td className="num font-semibold text-gold-bright p-3">{formatDivine(total, divineChaos)} div</td>
                <td className="num p-3">
                  <button className="btn text-xs" onClick={clearList}>
                    {t("clear")}
                  </button>
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}
    </div>
  );
}
