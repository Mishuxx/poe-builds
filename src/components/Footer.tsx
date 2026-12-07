"use client";

import { usePathname } from "next/navigation";
import { useApp } from "./AppProvider";

export function Footer() {
  const { t } = useApp();
  const path = usePathname();
  if (path.startsWith("/overlay")) return null;
  return (
    <footer className="border-t border-line text-xs text-muted">
      <div className="max-w-7xl mx-auto px-4 py-4 flex flex-wrap gap-x-4 gap-y-1 justify-between">
        <span>{t("footer")}</span>
        <span>
          Data:{" "}
          <a className="hover:text-gold" href="https://www.pathofexile.com/ladders" target="_blank" rel="noreferrer">
            GGG Ladder
          </a>{" "}
          ·{" "}
          <a className="hover:text-gold" href="https://poe.ninja" target="_blank" rel="noreferrer">
            poe.ninja
          </a>{" "}
          ·{" "}
          <a className="hover:text-gold" href="https://poe.watch" target="_blank" rel="noreferrer">
            poe.watch
          </a>
        </span>
      </div>
    </footer>
  );
}
