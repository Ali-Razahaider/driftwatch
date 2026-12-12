import { ImageResponse } from "next/og";

export const alt = "Driftwatch: know what breaks before it breaks";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Og() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0b1220", padding: 72, fontFamily: "sans-serif", color: "#f3f4f0" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <svg width="48" height="48" viewBox="0 0 32 32">
            <circle cx="15" cy="17" r="13" fill="#f3f4f0" />
            <path d="M15 17 L15 4 A13 13 0 0 1 26.26 10.5 Z" fill="#6e8bff" opacity="0.6" />
            <path d="M15 17 L26.26 10.5" stroke="#0b1220" strokeWidth="1.9" strokeLinecap="round" />
            <circle cx="27.2" cy="5.2" r="3.4" fill="#f2a51a" stroke="#0b1220" strokeWidth="1.6" />
          </svg>
          <div style={{ display: "flex", fontSize: 36, fontWeight: 700 }}>driftwatch</div>
        </div>
        <div style={{ display: "flex", fontSize: 84, fontWeight: 700, letterSpacing: -3, lineHeight: 1.02 }}>The ground moves under your code every day.</div>
        <div style={{ display: "flex", gap: 40, fontSize: 28, color: "#c9d2e0" }}>
          <span style={{ display: "flex", color: "#f2a51a" }}>● What will break</span>
          <span style={{ display: "flex", color: "#ff8b8e" }}>● What can be exploited</span>
          <span style={{ display: "flex" }}>Watched by six agents</span>
        </div>
      </div>
    ),
    size,
  );
}
