"use client";

import React from "react";

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

type Corners = { tl: boolean; tr: boolean; br: boolean; bl: boolean };

type Part = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  corners: Corners;
};

type DownState =
  | {
      kind: "pending";
      x: number;
      y: number;
      overPartId?: string;
      offsetX?: number;
      offsetY?: number;
    }
  | { kind: "dragging"; partId: string; offsetX: number; offsetY: number }
  | {
      kind: "drawing";
      startX: number;
      startY: number;
      curX: number;
      curY: number;
    }
  | null;

const CLICK_THRESHOLD = 3;
const NEW_PILL_MIN = 40;
const PART_MIN = 20;
const CUT_GAP = 2;

function randomColor() {
  const palette = ["hsla(50, 96%, 72%, 0.9)", "hsla(8, 48%, 76%, 0.9)"];
  return palette[Math.floor(Math.random() * palette.length)];
}

function isPointInPart(px: number, py: number, part: Part) {
  return (
    px >= part.x &&
    px <= part.x + part.width &&
    py >= part.y &&
    py <= part.y + part.height
  );
}

function topLeftAndSize(a: number, b: number) {
  const min = Math.min(a, b);
  const max = Math.max(a, b);
  return { start: min, size: max - min };
}

function PartBox({ part, dragging }: { part: Part; dragging: boolean }) {
  const ref = React.useRef<HTMLDivElement | null>(null);

  React.useLayoutEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    el.style.setProperty("--x", `${part.x}px`);
    el.style.setProperty("--y", `${part.y}px`);
    el.style.setProperty("--w", `${part.width}px`);
    el.style.setProperty("--h", `${part.height}px`);
    el.style.setProperty("--bg", part.color);
  }, [part.x, part.y, part.width, part.height, part.color]);

  return (
    <div
      ref={ref}
      aria-label="Pill part"
      className={cx(
        "absolute left-[var(--x)] top-[var(--y)] w-[var(--w)] h-[var(--h)] bg-[var(--bg)]",

        "border-2 border-black/30 box-border shadow-[0_4px_10px_rgba(0,0,0,0.12)] ring-1 ring-white/40",
        "mix-blend-multiply transition-[box-shadow,transform] duration-150 ease-out",
        dragging ? "cursor-grabbing" : "cursor-grab",

        part.corners.tl ? "rounded-tl-[20px]" : "rounded-tl-none",
        part.corners.tr ? "rounded-tr-[20px]" : "rounded-tr-none",
        part.corners.br ? "rounded-br-[20px]" : "rounded-br-none",
        part.corners.bl ? "rounded-bl-[20px]" : "rounded-bl-none"
      )}
    />
  );
}

export default function PillSplitter() {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const idRef = React.useRef(0);
  const [parts, setParts] = React.useState<Part[]>([]);
  const [mouse, setMouse] = React.useState<{
    x: number;
    y: number;
    inside: boolean;
  }>({ x: 0, y: 0, inside: false });
  const [down, setDown] = React.useState<DownState>(null);

  const toLocal = React.useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  }, []);

  const setSplitVars = React.useCallback((x: number, y: number) => {
    const el = containerRef.current;
    if (!el) return;
    el.style.setProperty("--split-x", `${x}px`);
    el.style.setProperty("--split-y", `${y}px`);
  }, []);

  const setDrawVars = React.useCallback(
    (x: number, y: number, w: number, h: number) => {
      const el = containerRef.current;
      if (!el) return;
      el.style.setProperty("--draw-x", `${x}px`);
      el.style.setProperty("--draw-y", `${y}px`);
      el.style.setProperty("--draw-w", `${w}px`);
      el.style.setProperty("--draw-h", `${h}px`);
    },
    []
  );

  const onPointerMove = (e: React.PointerEvent) => {
    const { x, y } = toLocal(e.clientX, e.clientY);
    setMouse({ x, y, inside: true });
    setSplitVars(x, y);

    if (!down) return;

    if (down.kind === "pending") {
      const dx = x - down.x;
      const dy = y - down.y;
      if (Math.hypot(dx, dy) > CLICK_THRESHOLD) {
        if (down.overPartId) {
          setDown({
            kind: "dragging",
            partId: down.overPartId,
            offsetX: down.offsetX ?? 0,
            offsetY: down.offsetY ?? 0,
          });
        } else {
          setDown({
            kind: "drawing",
            startX: down.x,
            startY: down.y,
            curX: x,
            curY: y,
          });
        }
      }
    } else if (down.kind === "dragging") {
      const { partId, offsetX, offsetY } = down;
      setParts((prev) =>
        prev.map((p) =>
          p.id === partId ? { ...p, x: x - offsetX, y: y - offsetY } : p
        )
      );
    } else if (down.kind === "drawing") {
      setDown({ ...down, curX: x, curY: y });
      const { startX, startY } = down;
      const { start: left, size: w } = topLeftAndSize(startX, x);
      const { start: top, size: h } = topLeftAndSize(startY, y);
      setDrawVars(
        left,
        top,
        Math.max(NEW_PILL_MIN, w),
        Math.max(NEW_PILL_MIN, h)
      );
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const { x, y } = toLocal(e.clientX, e.clientY);
    setSplitVars(x, y);

    let overPartId: string | undefined;
    let offsetX: number | undefined;
    let offsetY: number | undefined;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (isPointInPart(x, y, p)) {
        overPartId = p.id;
        offsetX = x - p.x;
        offsetY = y - p.y;
        break;
      }
    }

    setDown({ kind: "pending", x, y, overPartId, offsetX, offsetY });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    if (!down) return;

    if (down.kind === "pending") {
      performSplitAt(mouse.x, mouse.y);
    } else if (down.kind === "drawing") {
      const { startX, startY, curX, curY } = down;
      const { start: left, size: wRaw } = topLeftAndSize(startX, curX);
      const { start: top, size: hRaw } = topLeftAndSize(startY, curY);
      const width = Math.max(NEW_PILL_MIN, wRaw);
      const height = Math.max(NEW_PILL_MIN, hRaw);
      const xAdj = curX >= startX ? left : startX - width;
      const yAdj = curY >= startY ? top : startY - height;

      const id = `part_${idRef.current++}`;
      setParts((prev) => [
        ...prev,
        {
          id,
          x: xAdj,
          y: yAdj,
          width,
          height,
          color: randomColor(),
          corners: { tl: true, tr: true, br: true, bl: true },
        },
      ]);
    } else if (down.kind === "dragging") {
      const partId = down.partId;

      setParts((prev) => {
        const idx = prev.findIndex((p) => p.id === partId);
        if (idx === -1) return prev;
        const next = prev.slice();
        const [p] = next.splice(idx, 1);
        next.push(p);
        return next;
      });
    }

    setDown(null);
  };

  const onMouseEnter = () => setMouse((m) => ({ ...m, inside: true }));
  const onMouseLeave = () => setMouse((m) => ({ ...m, inside: false }));

  function performSplitAt(splitX: number, splitY: number) {
    setParts((prev) => {
      const vParts: Part[] = [];
      for (const p of prev) {
        if (splitX > p.x && splitX < p.x + p.width) {
          const leftW = splitX - p.x;
          const rightW = p.x + p.width - splitX;
          if (leftW >= PART_MIN && rightW >= PART_MIN) {
            vParts.push(
              {
                id: `part_${idRef.current++}`,
                x: p.x,
                y: p.y,
                width: leftW,
                height: p.height,
                color: p.color,
                corners: {
                  tl: p.corners.tl,
                  tr: false,
                  br: false,
                  bl: p.corners.bl,
                },
              },
              {
                id: `part_${idRef.current++}`,
                x: splitX,
                y: p.y,
                width: rightW,
                height: p.height,
                color: p.color,
                corners: {
                  tl: false,
                  tr: p.corners.tr,
                  br: p.corners.br,
                  bl: false,
                },
              }
            );
          } else {
            const centerX = p.x + p.width / 2;
            const moveLeft = centerX < splitX;
            vParts.push({
              ...p,
              x: moveLeft ? splitX - p.width - CUT_GAP : splitX + CUT_GAP,
            });
          }
        } else {
          vParts.push(p);
        }
      }

      const hParts: Part[] = [];
      for (const p of vParts) {
        if (splitY > p.y && splitY < p.y + p.height) {
          const topH = splitY - p.y;
          const bottomH = p.y + p.height - splitY;
          if (topH >= PART_MIN && bottomH >= PART_MIN) {
            hParts.push(
              {
                id: `part_${idRef.current++}`,
                x: p.x,
                y: p.y,
                width: p.width,
                height: topH,
                color: p.color,
                corners: {
                  tl: p.corners.tl,
                  tr: p.corners.tr,
                  br: false,
                  bl: false,
                },
              },
              {
                id: `part_${idRef.current++}`,
                x: p.x,
                y: splitY,
                width: p.width,
                height: bottomH,
                color: p.color,
                corners: {
                  tl: false,
                  tr: false,
                  br: p.corners.br,
                  bl: p.corners.bl,
                },
              }
            );
          } else {
            const centerY = p.y + p.height / 2;
            const moveUp = centerY < splitY;
            hParts.push({
              ...p,
              y: moveUp ? splitY - p.height - CUT_GAP : splitY + CUT_GAP,
            });
          }
        } else {
          hParts.push(p);
        }
      }

      return hParts;
    });
  }

  const drawing = down && down.kind === "drawing";
  if (drawing) {
    const { startX, startY, curX, curY } = down;
    const { start: left, size: w } = topLeftAndSize(startX, curX);
    const { start: top, size: h } = topLeftAndSize(startY, curY);
    setDrawVars(
      left,
      top,
      Math.max(NEW_PILL_MIN, w),
      Math.max(NEW_PILL_MIN, h)
    );
  }

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden select-none">
      <div
        ref={containerRef}
        className={cx(
          "absolute inset-0 bg-[#b9d3f3] cursor-crosshair",
          "[&_.cross-v]:left-[var(--split-x)]",
          "[&_.cross-h]:top-[var(--split-y)]",
          "[&_.draw]:left-[var(--draw-x)] [&_.draw]:top-[var(--draw-y)] [&_.draw]:w-[var(--draw-w)] [&_.draw]:h-[var(--draw-h)]",
          "[&_.cross-dot]:left-[var(--split-x)] [&_.cross-dot]:top-[var(--split-y)] [&_.cross-dot]:-translate-x-1/2 [&_.cross-dot]:-translate-y-1/2"
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        role="application"
        aria-label="Pill splitter canvas"
      >
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-[linear-gradient(to_top,rgba(0,0,0,0.08),transparent)]" />

        <div className="absolute left-3 top-3 z-30 flex items-center gap-2 rounded-md border border-black/10 bg-white/70 px-2 py-1 shadow-sm backdrop-blur">
          <button
            className="rounded-md bg-black/80 px-3 py-1 text-sm text-white hover:bg-black/70"
            onClick={() => setParts([])}
          >
            Clear
          </button>
          <span className="text-xs text-black/60">
            Drag to draw • Drag pills to move • Click to split
          </span>
        </div>

        {parts.map((p) => (
          <PartBox
            key={p.id}
            part={p}
            dragging={down?.kind === "dragging" && down.partId === p.id}
          />
        ))}

        {drawing && (
          <div
            className={cx(
              "draw absolute z-10 border border-dashed border-black/30 bg-white/20 shadow-[0_4px_10px_rgba(0,0,0,0.12)]",
              "rounded-[20px]"
            )}
          />
        )}

        {mouse.inside && (
          <>
            <div className="cross-v pointer-events-none absolute z-20 h-full w-[2px] bg-black/40 shadow-[0_0_0_1px_rgba(255,255,255,0.2)]" />
            <div className="cross-h pointer-events-none absolute z-20 w-full h-[2px] bg-black/40 shadow-[0_0_0_1px_rgba(255,255,255,0.2)]" />
            <div className="cross-dot pointer-events-none absolute z-20 h-[6px] w-[6px] rounded-full bg-black/55 shadow-[0_0_0_1px_rgba(255,255,255,0.6)]" />
          </>
        )}
      </div>
    </div>
  );
}
