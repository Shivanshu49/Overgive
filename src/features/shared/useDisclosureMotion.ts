"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const DEFAULT_EXIT_MS = 120;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Interruptible open/close motion state for panels and disclosures.
 * Closing mid-exit reverses immediately; reduced motion unmounts in 0ms.
 */
export function useAnimatedDisclosure(
  initialOpen = false,
  exitMs = DEFAULT_EXIT_MS,
) {
  const [phase, setPhase] = useState<"closed" | "open" | "closing">(
    initialOpen ? "open" : "closed",
  );
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const open = useCallback(() => {
    clearTimer();
    setPhase("open");
  }, [clearTimer]);

  const close = useCallback(() => {
    clearTimer();
    if (prefersReducedMotion() || exitMs <= 0) {
      setPhase("closed");
      return;
    }
    setPhase("closing");
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setPhase("closed");
    }, exitMs);
  }, [clearTimer, exitMs]);

  const closeImmediate = useCallback(() => {
    clearTimer();
    setPhase("closed");
  }, [clearTimer]);

  const toggle = useCallback(() => {
    if (phase === "open") {
      close();
    } else {
      open();
    }
  }, [phase, open, close]);

  return {
    isOpen: phase === "open",
    isMounted: phase !== "closed",
    isClosing: phase === "closing",
    open,
    close,
    closeImmediate,
    toggle,
  };
}

/**
 * Interruptible single-item selection motion for expandable table rows.
 * Switching to another row is instant; closing the open row animates out in exitMs.
 */
export function useAnimatedSelection(exitMs = DEFAULT_EXIT_MS) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [renderedId, setRenderedId] = useState<string | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const closeImmediate = useCallback(() => {
    clearTimer();
    setActiveId(null);
    setRenderedId(null);
    setIsClosing(false);
  }, [clearTimer]);

  const toggle = useCallback(
    (id: string) => {
      clearTimer();
      if (activeId === id) {
        setActiveId(null);
        if (prefersReducedMotion() || exitMs <= 0) {
          setRenderedId(null);
          setIsClosing(false);
          return;
        }
        setIsClosing(true);
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          setRenderedId(null);
          setIsClosing(false);
        }, exitMs);
        return;
      }

      setActiveId(id);
      setRenderedId(id);
      setIsClosing(false);
    },
    [activeId, clearTimer, exitMs],
  );

  return {
    activeId,
    renderedId,
    isClosing,
    toggle,
    closeImmediate,
  };
}
