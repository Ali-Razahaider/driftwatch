import type { GlyphName } from "@/lib/content";

/** One line-drawn glyph per agent, 24×24, stroke-based so it inherits colour. */
export function Glyph({ name, className = "h-6 w-6" }: { name: GlyphName; className?: string }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      {name === "herald" && (
        <g {...p}>
          <rect x="3.5" y="4" width="11" height="15" rx="2" />
          <path d="M6.5 8.5h5M6.5 11.5h5M6.5 14.5h3" />
          <path d="M17.5 8.5a4 4 0 0 1 0 6M19.8 6.3a7.2 7.2 0 0 1 0 10.4" />
        </g>
      )}
      {name === "scout" && (
        <g {...p}>
          <circle cx="10.5" cy="10.5" r="6" />
          <path d="M10.5 6.8v1.6M10.5 12.6v1.6M6.8 10.5h1.6M12.6 10.5h1.6M15 15l5 5" />
        </g>
      )}
      {name === "warden" && (
        <g {...p}>
          <path d="M12 3.2 19 6v5.4c0 4.3-2.9 7.6-7 9.4-4.1-1.8-7-5.1-7-9.4V6z" />
          <path d="M12 8.2v4l2.6 1.6" />
        </g>
      )}
      {name === "tracer" && (
        <g {...p}>
          <circle cx="5.5" cy="6" r="2.2" />
          <circle cx="18.5" cy="12" r="2.2" />
          <circle cx="7.5" cy="18.5" r="2.2" />
          <path d="M7.6 6.9 16.4 11M16.4 13.1 9.6 17.6" strokeDasharray="2 2.4" />
        </g>
      )}
      {name === "marshal" && (
        <g {...p}>
          <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2H5z" />
          <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
          <path d="M12 3v2" />
        </g>
      )}
      {name === "mender" && (
        <g {...p}>
          <path d="M14.7 6.3a4 4 0 0 0 5 5L12 19a2.8 2.8 0 0 1-4-4z" />
          <path d="M4.5 4.5l3 3M7.5 4.5l-3 3" />
        </g>
      )}
    </svg>
  );
}
