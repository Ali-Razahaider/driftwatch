"use client";

import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "./useInView";

/** A statement whose words light up as you scroll through it. Key words take a signal colour. */
export function ScrollWords({ text, accents = {} }: { text: string; accents?: Record<string, string> }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    if (reducedMotion()) {
      setP(1);
      return;
    }
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight;
        // 0 when the top reaches 85% of the viewport, 1 when the bottom passes 35%
        setP(Math.max(0, Math.min(1, (vh * 0.85 - r.top) / (r.height + vh * 0.5))));
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  const words = text.split(" ");
  return (
    <p ref={ref} className="display text-[2.2rem] leading-[1.12] text-balance sm:text-[3.6rem]">
      {words.map((w, i) => {
        const on = p * words.length * 1.15 > i;
        const key = w.replace(/[.,]/g, "").toLowerCase();
        return (
          <span key={i} className="transition-colors duration-300" style={{ color: on ? accents[key] ?? "var(--color-ink)" : "rgba(15,23,36,.16)" }}>
            {w}{" "}
          </span>
        );
      })}
    </p>
  );
}
