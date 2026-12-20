import { tr } from "@/i18n/studioText";
import { useRef, useState, useEffect } from "react";
import { defaults, type Bounds, type Dimension } from "./layout";

export function useViewport() {
  const [size, set] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const resize = () => set({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  return size;
}
export function Resize({
  name,
  bounds,
  change,
}: {
  name: Dimension;
  bounds: Bounds;
  change: (value: number) => void;
}) {
  const start = useRef<{ at: number; size: number; id: number } | null>(null);
  const horizontal = name === "height";
  const label = {
    library: tr("左侧面板宽度"),
    inspector: tr("指令面板宽度"),
    conversation: tr("AI 会话宽度"),
    height: tr("AI 会话高度"),
  }[name];
  const direction = name === "library" ? 1 : -1;
  const { min, max, value } = bounds;
  const adjust = (next: number) => change(Math.max(min, Math.min(max, Math.round(next))));
  return (
    <div
      role="slider"
      aria-label={label}
      aria-orientation={horizontal ? "vertical" : "horizontal"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={value + tr(" 像素")}
      tabIndex={0}
      className="st-resize"
      title={label + tr(" · 拖动或使用方向键，双击复位")}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { at: horizontal ? event.clientY : event.clientX, size: value, id: event.pointerId };
      }}
      onPointerMove={(event) => {
        const origin = start.current;
        if (!origin || origin.id !== event.pointerId) return;
        adjust(origin.size + direction * ((horizontal ? event.clientY : event.clientX) - origin.at));
      }}
      onLostPointerCapture={() => {
        start.current = null;
      }}
      onDoubleClick={() => change(defaults[name])}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 32 : 8;
        if (event.key === "Home") adjust(min);
        else if (event.key === "End") adjust(max);
        else if (event.key === "Enter") change(defaults[name]);
        else if (event.key === (horizontal ? "ArrowDown" : "ArrowRight")) adjust(value + step * direction);
        else if (event.key === (horizontal ? "ArrowUp" : "ArrowLeft")) adjust(value - step * direction);
        else return;
        event.preventDefault();
      }}
    />
  );
}
