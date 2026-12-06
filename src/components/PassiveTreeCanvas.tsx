"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CompactTreeLayout, LayoutNode, TreePathStep } from "@/lib/treePlanner";

// Module-level cache so the tree layout is only fetched once per session
let layoutCache: CompactTreeLayout | null = null;
let layoutPromise: Promise<CompactTreeLayout> | null = null;

function loadLayout(): Promise<CompactTreeLayout> {
  if (layoutCache) return Promise.resolve(layoutCache);
  if (!layoutPromise) {
    layoutPromise = fetch("/api/tree/layout")
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        layoutCache = d as CompactTreeLayout;
        return layoutCache;
      });
  }
  return layoutPromise;
}

type Cam = { x: number; y: number; scale: number };

export function PassiveTreeCanvas({
  allocatedNodes,
  steps,
  focusNodeId,
  es,
}: {
  allocatedNodes: number[];
  steps: TreePathStep[];
  focusNodeId: number | null;
  es: boolean;
}) {
  const [layout, setLayout] = useState<CompactTreeLayout | null>(layoutCache);
  const [err, setErr] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const [cam, setCam] = useState<Cam>({ x: 0, y: 0, scale: 0.04 });
  const dragRef = useRef<{ down: boolean; sx: number; sy: number; cx: number; cy: number }>({
    down: false,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
  });

  const [hovered, setHovered] = useState<{
    node: LayoutNode;
    sx: number;
    sy: number;
  } | null>(null);

  useEffect(() => {
    if (layout) return;
    loadLayout()
      .then(setLayout)
      .catch((e) => setErr(String(e.message ?? e)));
  }, [layout]);

  const nodeById = useMemo(() => {
    const m = new Map<number, LayoutNode>();
    if (layout) for (const n of layout.nodes) m.set(n.id, n);
    return m;
  }, [layout]);

  const allocSet = useMemo(() => new Set(allocatedNodes), [allocatedNodes]);

  // Map each planned path node -> step info
  const plannedMap = useMemo(() => {
    const m = new Map<number, { step: TreePathStep; isTarget: boolean }>();
    for (const st of steps) {
      for (const n of st.path) {
        m.set(n.id, { step: st, isTarget: n.id === st.target.id });
      }
    }
    return m;
  }, [steps]);

  const fitBox = useCallback(
    (minX: number, maxX: number, minY: number, maxY: number) => {
      const el = wrapRef.current;
      const w = el?.clientWidth || 720;
      const h = el?.clientHeight || 460;
      const dx = Math.max(1200, maxX - minX);
      const dy = Math.max(1200, maxY - minY);
      const scale = Math.min((w * 0.84) / dx, (h * 0.84) / dy);
      setCam({ x: (minX + maxX) / 2, y: (minY + maxY) / 2, scale: Math.min(0.28, Math.max(0.015, scale)) });
    },
    [],
  );

  const fitBuild = useCallback(() => {
    if (!layout) return;
    const ids = [...allocatedNodes, ...steps.flatMap((s) => s.path.map((n) => n.id))];
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const id of ids) {
      const n = nodeById.get(id);
      if (!n) continue;
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    if (!Number.isFinite(minX)) {
      fitBox(layout.bounds.minX, layout.bounds.maxX, layout.bounds.minY, layout.bounds.maxY);
    } else {
      fitBox(minX - 600, maxX + 600, minY - 600, maxY + 600);
    }
  }, [layout, allocatedNodes, steps, nodeById, fitBox]);

  const fitAll = useCallback(() => {
    if (!layout) return;
    fitBox(layout.bounds.minX, layout.bounds.maxX, layout.bounds.minY, layout.bounds.maxY);
  }, [layout, fitBox]);

  // Auto-fit when layout or build changes
  useEffect(() => {
    if (layout) fitBuild();
  }, [layout, fitBuild]);

  // Pan & zoom to clicked step notable
  useEffect(() => {
    if (!focusNodeId) return;
    const n = nodeById.get(focusNodeId);
    if (!n) return;
    setCam((c) => ({ x: n.x, y: n.y, scale: Math.max(c.scale, 0.13) }));
  }, [focusNodeId, nodeById]);

  // Draw canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !layout) return;

    const dpr = window.devicePixelRatio || 1;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = "#0b0907";
    ctx.fillRect(0, 0, w, h);

    // Subtle radial vignette
    const grad = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, Math.max(w, h) * 0.7);
    grad.addColorStop(0, "rgba(200, 169, 106, 0.05)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0.35)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const toSx = (wx: number) => (wx - cam.x) * cam.scale + w / 2;
    const toSy = (wy: number) => (wy - cam.y) * cam.scale + h / 2;

    // 1. Draw unallocated background edges
    ctx.strokeStyle = "rgba(154, 140, 118, 0.14)";
    ctx.lineWidth = Math.max(0.6, cam.scale * 16);
    ctx.beginPath();
    for (const [aId, bId] of layout.edges) {
      const a = nodeById.get(aId);
      const b = nodeById.get(bId);
      if (!a || !b) continue;
      const aAlloc = allocSet.has(aId);
      const bAlloc = allocSet.has(bId);
      const aPlan = plannedMap.has(aId);
      const bPlan = plannedMap.has(bId);
      if ((aAlloc && bAlloc) || ((aPlan || aAlloc) && (bPlan || bAlloc) && (aPlan || bPlan))) {
        continue;
      }
      ctx.moveTo(toSx(a.x), toSy(a.y));
      ctx.lineTo(toSx(b.x), toSy(b.y));
    }
    ctx.stroke();

    // 2. Draw allocated edges (warm gold)
    ctx.strokeStyle = "rgba(232, 207, 143, 0.85)";
    ctx.lineWidth = Math.max(1.5, cam.scale * 36);
    ctx.beginPath();
    for (const [aId, bId] of layout.edges) {
      if (!allocSet.has(aId) || !allocSet.has(bId)) continue;
      const a = nodeById.get(aId);
      const b = nodeById.get(bId);
      if (!a || !b) continue;
      ctx.moveTo(toSx(a.x), toSy(a.y));
      ctx.lineTo(toSx(b.x), toSy(b.y));
    }
    ctx.stroke();

    // 3. Draw suggested path edges (glowing teal/emerald)
    ctx.strokeStyle = "#2dd4bf";
    ctx.lineWidth = Math.max(2.2, cam.scale * 46);
    ctx.beginPath();
    for (const [aId, bId] of layout.edges) {
      const aPlan = plannedMap.has(aId);
      const bPlan = plannedMap.has(bId);
      if (!aPlan && !bPlan) continue;
      if (!((aPlan || allocSet.has(aId)) && (bPlan || allocSet.has(bId)))) continue;
      const a = nodeById.get(aId);
      const b = nodeById.get(bId);
      if (!a || !b) continue;
      ctx.moveTo(toSx(a.x), toSy(a.y));
      ctx.lineTo(toSx(b.x), toSy(b.y));
    }
    ctx.stroke();

    // 4. Draw nodes
    const baseR = (kind: LayoutNode["kind"]) =>
      kind === "keystone" ? 85 : kind === "notable" ? 58 : kind === "jewel" ? 54 : 30;

    for (const n of layout.nodes) {
      const sx = toSx(n.x);
      const sy = toSy(n.y);
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;

      const isAlloc = allocSet.has(n.id);
      const planInfo = plannedMap.get(n.id);
      const r = Math.max(isAlloc || planInfo ? 3 : 1.4, baseR(n.kind) * cam.scale);

      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);

      if (planInfo) {
        ctx.fillStyle = planInfo.isTarget ? "#2dd4bf" : "#0d9488";
        ctx.fill();
        ctx.strokeStyle = "#ccfbf1";
        ctx.lineWidth = planInfo.isTarget ? 2 : 1.2;
        ctx.stroke();
      } else if (isAlloc) {
        ctx.fillStyle = n.kind === "keystone" || n.kind === "notable" ? "#e8cf8f" : "#c8a96a";
        ctx.fill();
        ctx.strokeStyle = "#fff4d1";
        ctx.lineWidth = n.kind === "small" ? 0.8 : 1.5;
        ctx.stroke();
      } else {
        ctx.fillStyle =
          n.kind === "keystone"
            ? "rgba(200, 169, 106, 0.35)"
            : n.kind === "notable"
              ? "rgba(154, 140, 118, 0.30)"
              : "rgba(154, 140, 118, 0.16)";
        ctx.fill();
      }

      // Highlight focused or hovered node
      if (focusNodeId === n.id || hovered?.node.id === n.id) {
        ctx.beginPath();
        ctx.arc(sx, sy, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // 5. Draw numbered step badges & labels on suggested target Notables
    for (const st of steps) {
      const n = nodeById.get(st.target.id);
      if (!n) continue;
      const sx = toSx(n.x);
      const sy = toSy(n.y);
      if (sx < -60 || sx > w + 60 || sy < -60 || sy > h + 60) continue;

      const badgeR = 10;
      ctx.beginPath();
      ctx.arc(sx, sy, badgeR, 0, Math.PI * 2);
      ctx.fillStyle = "#0f766e";
      ctx.fill();
      ctx.strokeStyle = "#5eead4";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(st.step), sx, sy + 0.5);

      if (cam.scale >= 0.045) {
        ctx.font = "600 11px system-ui, sans-serif";
        const label = `${st.step}. ${st.target.name}`;
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = "rgba(13, 11, 9, 0.85)";
        ctx.fillRect(sx - tw / 2 - 4, sy - badgeR - 18, tw + 8, 15);
        ctx.fillStyle = "#99f6e4";
        ctx.fillText(label, sx, sy - badgeR - 10);
      }
    }

    ctx.restore();
  }, [layout, cam, allocSet, plannedMap, nodeById, steps, focusNodeId, hovered]);

  // Hit-testing on hover
  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !layout) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (dragRef.current.down) {
      const dx = (e.clientX - dragRef.current.sx) / cam.scale;
      const dy = (e.clientY - dragRef.current.sy) / cam.scale;
      setCam((c) => ({ ...c, x: dragRef.current.cx - dx, y: dragRef.current.cy - dy }));
      setHovered(null);
      return;
    }

    const wx = (mx - rect.width / 2) / cam.scale + cam.x;
    const wy = (my - rect.height / 2) / cam.scale + cam.y;
    const hitRadius = Math.max(95, 14 / cam.scale);
    const hitSq = hitRadius * hitRadius;

    let best: LayoutNode | null = null;
    let bestD = hitSq;
    for (const n of layout.nodes) {
      const d = (n.x - wx) ** 2 + (n.y - wy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    setHovered(best ? { node: best, sx: mx, sy: my } : null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setCam((c) => ({ ...c, scale: Math.min(0.35, Math.max(0.015, c.scale * factor)) }));
  };

  if (err) return <div className="text-xs text-down">{err}</div>;

  return (
    <div className="rounded-md border border-line bg-[#0b0907] overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-panel border-b border-line text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#e8cf8f]" />
            {es ? "Tu árbol (PoB)" : "Your tree (PoB)"}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#2dd4bf]" />
            {es ? "Ruta sugerida (pasos 1–7)" : "Suggested path (steps 1–7)"}
          </span>
          <span className="hidden sm:flex items-center gap-1.5 text-muted">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#9a8c76]/30" />
            {es ? "Arrastra para mover · Rueda para zoom" : "Drag to pan · Wheel to zoom"}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button className="btn text-[11px] py-0.5 px-2" onClick={fitBuild}>
            {es ? "Centrar en build" : "Focus build"}
          </button>
          <button className="btn text-[11px] py-0.5 px-2" onClick={fitAll}>
            {es ? "Árbol completo" : "Full tree"}
          </button>
          <button
            className="btn text-[11px] py-0.5 px-2"
            onClick={() => setCam((c) => ({ ...c, scale: Math.min(0.35, c.scale * 1.3) }))}
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            className="btn text-[11px] py-0.5 px-2"
            onClick={() => setCam((c) => ({ ...c, scale: Math.max(0.015, c.scale / 1.3) }))}
            aria-label="Zoom out"
          >
            −
          </button>
        </div>
      </div>

      {/* Canvas viewport */}
      <div ref={wrapRef} className="relative w-full h-[420px] sm:h-[480px] select-none">
        {!layout && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-muted animate-pulse">
            {es ? "Cargando mapa del árbol pasivo de PoE 1…" : "Loading PoE 1 passive skill tree map…"}
          </div>
        )}
        <canvas
          ref={canvasRef}
          className="w-full h-full block cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            dragRef.current = { down: true, sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={() => {
            dragRef.current.down = false;
          }}
          onPointerLeave={() => {
            dragRef.current.down = false;
            setHovered(null);
          }}
          onPointerMove={handleMove}
          onWheel={handleWheel}
        />

        {/* Hover Tooltip */}
        {hovered && (
          <div
            className="pointer-events-none absolute z-10 max-w-xs rounded border border-gold/60 bg-panel/95 p-2.5 text-xs shadow-lg"
            style={{
              left: Math.min(hovered.sx + 14, (wrapRef.current?.clientWidth ?? 600) - 260),
              top: Math.max(8, hovered.sy - 12),
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-gold-bright">{hovered.node.name}</span>
              {plannedMap.has(hovered.node.id) ? (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#0f766e] text-[#ccfbf1]">
                  {es
                    ? `Paso ${plannedMap.get(hovered.node.id)!.step.step}`
                    : `Step ${plannedMap.get(hovered.node.id)!.step.step}`}
                </span>
              ) : allocSet.has(hovered.node.id) ? (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-gold/20 text-gold-bright">
                  {es ? "Asignado" : "Allocated"}
                </span>
              ) : null}
            </div>
            {hovered.node.stats.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-[11px] text-text/90">
                {hovered.node.stats.map((s, i) => (
                  <li key={i}>• {s}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
