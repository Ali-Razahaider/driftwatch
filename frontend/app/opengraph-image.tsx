import { ImageResponse } from "next/og";

export const alt = "Defuse: find the time bombs in your code";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const ROWS = [
  ["28 OCT 25", "CLAUDE-3-5-SONNET-20240620", "DEPARTED", "#ff6b5e"],
  ["23 OCT 26", "GPT-3.5-TURBO", "DEPARTED", "#ff6b5e"],
  ["01 DEC 26", "GEMINI-2.5-PRO", "REROUTED", "#ff6b5e"],
  ["22 JAN 27", "CLAUDE-OPUS-4-5-20251101", "FINAL CALL", "#ff9b42"],
];

export default function Og() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#eef1f3", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#121821" }}>Defuse</div>
        <div style={{ display: "flex", fontSize: 72, fontWeight: 700, color: "#121821", letterSpacing: -2, marginTop: 24, lineHeight: 1.05 }}>
          Find the time bombs in your code.
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 40, background: "#15181d", borderRadius: 18, padding: "26px 32px", gap: 12 }}>
          {ROWS.map(([d, id, st, c]) => (
            <div key={id} style={{ display: "flex", fontSize: 28, fontWeight: 600, letterSpacing: 2 }}>
              <span style={{ width: 200, color: "#f5b83d" }}>{d}</span>
              <span style={{ flex: 1, color: "#f5b83d" }}>{id}</span>
              <span style={{ color: c }}>{st}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
