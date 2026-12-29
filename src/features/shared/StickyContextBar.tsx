"use client";

export interface StickyContextItem {
  label: string;
  value: string;
  mono?: boolean;
  tone?: "default" | "loss" | "ok" | "warn";
}

export interface StickyContextBarProps {
  ariaLabel: string;
  title: string;
  items: readonly StickyContextItem[];
}

const TONE_COLOR: Record<NonNullable<StickyContextItem["tone"]>, string> = {
  default: "var(--ink-primary)",
  loss: "var(--status-loss-ink)",
  ok: "var(--status-ok-ink)",
  warn: "var(--status-warn-ink)",
};

/**
 * Ultra-compact single-row sticky summary strip (md+ viewports only so mobile stays uncrowded).
 */
export function StickyContextBar({
  ariaLabel,
  title,
  items,
}: StickyContextBarProps) {
  return (
    <div
      className="cf-sticky-strip hidden md:block"
      role="region"
      aria-label={ariaLabel}
    >
      <div className="cf-container flex items-center justify-between gap-4 py-2 text-xs">
        <span
          className="cf-font-display shrink-0 font-semibold"
          style={{ color: "var(--ink-primary)" }}
        >
          {title}
        </span>
        <dl className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {items.map((item) => (
            <div key={item.label} className="inline-flex items-baseline gap-1.5">
              <dt style={{ color: "var(--ink-muted)" }}>{item.label}</dt>
              <dd
                className={`${item.mono ? "tabular-money text-left " : ""}font-semibold`}
                style={{ color: TONE_COLOR[item.tone ?? "default"] }}
              >
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
