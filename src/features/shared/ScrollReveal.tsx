"use client";

import { type ReactNode, useEffect, useRef } from "react";

export interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  /** Sibling stagger delay in ms, capped at 90ms so duration (300ms) + delay stays <= 400ms. */
  delayMs?: number;
}

const SAFETY_REVEAL_MS = 1800;

/**
 * Reveals below-the-fold sections once on scroll using GPU-only transform + opacity.
 * Defaults to visible in SSR, when JS is off, when above the fold, or under prefers-reduced-motion.
 * A safety timer and passive scroll check guarantee elements never stay stuck at opacity: 0.
 */
export function ScrollReveal({
  children,
  className = "",
  delayMs = 0,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const clampedDelay = Math.max(0, Math.min(90, delayMs));

  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion || typeof IntersectionObserver === "undefined") {
      el.setAttribute("data-reveal", "visible");
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top <= window.innerHeight * 0.96) {
      el.setAttribute("data-reveal", "visible");
      return;
    }

    el.setAttribute("data-reveal", "hidden");

    let revealed = false;
    let safetyTimer: number | null = null;
    let observer: IntersectionObserver | null = null;

    const reveal = () => {
      if (revealed) {
        return;
      }
      revealed = true;
      el.setAttribute("data-reveal", "visible");
      observer?.disconnect();
      window.removeEventListener("scroll", checkInView);
      if (safetyTimer !== null) {
        window.clearTimeout(safetyTimer);
        safetyTimer = null;
      }
    };

    const checkInView = () => {
      const current = el.getBoundingClientRect();
      if (current.top <= window.innerHeight + 40) {
        reveal();
      }
    };

    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight + 40) {
            reveal();
            break;
          }
        }
      },
      { threshold: 0.01, rootMargin: "40px 0px" },
    );
    observer.observe(el);

    window.addEventListener("scroll", checkInView, { passive: true });
    safetyTimer = window.setTimeout(reveal, SAFETY_REVEAL_MS);

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", checkInView);
      if (safetyTimer !== null) {
        window.clearTimeout(safetyTimer);
      }
    };
  }, []);

  return (
    <div
      ref={ref}
      className={`cf-scroll-reveal ${className}`.trim()}
      data-reveal="visible"
      style={
        clampedDelay > 0 ? { transitionDelay: `${clampedDelay}ms` } : undefined
      }
    >
      {children}
    </div>
  );
}
