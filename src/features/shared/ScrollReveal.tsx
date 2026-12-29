"use client";

import { type ReactNode, useEffect, useRef } from "react";

export interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  /** Sibling stagger delay in ms, capped at 90ms so duration (300ms) + delay stays <= 400ms. */
  delayMs?: number;
}

const SAFETY_REVEAL_MS = 550;

/**
 * Reveals below-the-fold sections once on scroll using GPU-only transform + opacity.
 * Defaults to visible in SSR, when JS is off, when in or above the viewport, or under prefers-reduced-motion.
 * Uses threshold: 0, scroll/resize/rAF checks, and a 550ms safety fallback so elements never stick hidden.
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

    const isAtOrAboveFold = () =>
      el.getBoundingClientRect().top <= window.innerHeight;

    // Reveal immediately on mount if already visible or already scrolled past (e.g. dynamic chunk mount).
    if (isAtOrAboveFold()) {
      el.setAttribute("data-reveal", "visible");
      return;
    }

    el.setAttribute("data-reveal", "hidden");

    let revealed = false;
    let safetyTimer: number | null = null;
    let rafId: number | null = null;
    let observer: IntersectionObserver | null = null;

    const reveal = () => {
      if (revealed) {
        return;
      }
      revealed = true;
      el.setAttribute("data-reveal", "visible");
      observer?.disconnect();
      window.removeEventListener("scroll", checkInView);
      window.removeEventListener("resize", checkInView);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (safetyTimer !== null) {
        window.clearTimeout(safetyTimer);
        safetyTimer = null;
      }
    };

    const checkInView = () => {
      if (el.getBoundingClientRect().top <= window.innerHeight) {
        reveal();
      }
    };

    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting ||
            entry.boundingClientRect.top <= window.innerHeight
          ) {
            reveal();
            break;
          }
        }
      },
      { threshold: 0, rootMargin: "40px 0px" },
    );
    observer.observe(el);

    window.addEventListener("scroll", checkInView, { passive: true });
    window.addEventListener("resize", checkInView, { passive: true });
    rafId = window.requestAnimationFrame(checkInView);
    safetyTimer = window.setTimeout(reveal, SAFETY_REVEAL_MS);

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", checkInView);
      window.removeEventListener("resize", checkInView);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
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
