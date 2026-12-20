import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { cn } from "cn";

// Let the browser handle arrow keys, focus, wrapping and label sizing.
// Animate only an explicit selection change, never the initial mount or a resize.
export function Segmented<T extends string>({
  label,
  items,
  value,
  onChange,
  className,
}: {
  label: string;
  items: readonly (readonly [T, ReactNode])[];
  value: T;
  onChange: (key: T) => void;
  className?: string;
}) {
  const name = useId();
  const current = useRef<HTMLSpanElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const pill = current.current;
    const next = pill?.parentElement;
    const from = previous.current;
    previous.current = next ?? null;
    if (
      !pill ||
      !next ||
      !from?.isConnected ||
      from === next ||
      !pill.animate ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const a = from.getBoundingClientRect(),
      b = next.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const motion = pill.animate(
      [
        {
          transform: "translate(" + (a.left - b.left) + "px," + (a.top - b.top) + "px)",
          width: a.width + "px",
          height: a.height + "px",
        },
        { transform: "translate(0,0)", width: b.width + "px", height: b.height + "px" },
      ],
      { duration: 210, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
    return () => motion.cancel();
  }, [value]);
  return (
    <div className={cn("st-switch", className)} role="radiogroup" aria-label={label}>
      {items.map(([key, text]) => (
        <label key={key}>
          <input
            type="radio"
            name={name}
            checked={value === key}
            value={key}
            onChange={() => onChange(key)}
          />
          {value === key && <span aria-hidden ref={current} className="st-pill" />}
          <span className="relative z-sticky flex items-center gap-1.5">{text}</span>
        </label>
      ))}
    </div>
  );
}
