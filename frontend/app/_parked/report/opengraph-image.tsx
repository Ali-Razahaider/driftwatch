import { ImageResponse } from "next/og";

export const alt = "State of the stack: popular repos calling retired APIs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Og() {
  let a = 0, b = 0, top = "", pct = 0;
  try {
    const r = await fetch(`${process.env.API_INTERNAL_URL || "http://localhost:8002"}/api/report`, { cache: "no-store" });
    if (r.ok) {
      const d = await r.json();
      a = d.with_exploded;
      b = d.repos_scanned;
      top = d.top_identifiers?.[0]?.identifier || "";
      pct = d.pct_skippable;
    }
  } catch {}
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#15181d", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 30, color: "#8b93a1" }}>Defuse · State of the stack</div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 36 }}>
          <div style={{ display: "flex", fontSize: 190, fontWeight: 700, color: "#ff6b5e", lineHeight: 1 }}>
            {a}/{b}
          </div>
          <div style={{ display: "flex", fontSize: 46, fontWeight: 700, color: "white", lineHeight: 1.15, paddingBottom: 18, maxWidth: 640 }}>
            popular repos ship code calling an API that has already been shut down
          </div>
        </div>
        <div style={{ display: "flex", gap: 48, fontSize: 28, color: "#8b93a1" }}>
          {top && <span style={{ display: "flex" }}>Most common: <b style={{ color: "#f5b83d", marginLeft: 10 }}>{top}</b></span>}
          <span style={{ display: "flex" }}><b style={{ color: "#8fd3a8", marginRight: 10 }}>{pct}%</b> of dependency alerts are skippable</span>
        </div>
      </div>
    ),
    size,
  );
}
