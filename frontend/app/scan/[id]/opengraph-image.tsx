import { ImageResponse } from "next/og";

export const alt = "Driftwatch scan report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const GRADE: Record<string, string> = { A: "#12805c", B: "#3f8f4e", C: "#b7860f", D: "#d9660b", F: "#d92d20" };

export default async function Og({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let repo = "Scan report", headline = "Scanning…", grade = "", bombs = 0, exploited = 0, skip = 0, next = "";
  try {
    const res = await fetch(`${process.env.API_INTERNAL_URL || "http://localhost:8002"}/api/scans/${id}`, { cache: "no-store" });
    if (res.ok) {
      const s = await res.json();
      repo = s.repo.full_name;
      headline = s.summary?.headline || headline;
      grade = s.summary?.grade || "";
      bombs = (s.summary?.exploded || 0) + (s.summary?.ticking || 0) + (s.summary?.rerouted || 0);
      exploited = s.summary?.exploited || 0;
      skip = s.summary?.not_reachable || 0;
      next = s.summary?.next_bomb ? `${s.summary.next_bomb.days_left}` : "";
    }
  } catch {}
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#15181d", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", fontSize: 30, color: "#8b93a1" }}>Driftwatch report</div>
          {grade && (
            <div style={{ display: "flex", width: 110, height: 110, borderRadius: 18, background: GRADE[grade] || "#465262", color: "white", fontSize: 76, fontWeight: 700, alignItems: "center", justifyContent: "center" }}>
              {grade}
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 44, color: "#d5dae1" }}>{repo}</div>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 700, color: "#ffffff", marginTop: 12, lineHeight: 1.1, letterSpacing: -1 }}>{headline}</div>
        </div>
        <div style={{ display: "flex", gap: 56, fontSize: 30, color: "#8b93a1" }}>
          <span style={{ display: "flex" }}><b style={{ color: "#f5b83d", marginRight: 12 }}>{bombs}</b> time bombs</span>
          <span style={{ display: "flex" }}><b style={{ color: exploited ? "#ff6b5e" : "#f5b83d", marginRight: 12 }}>{exploited}</b> exploited vulns</span>
          <span style={{ display: "flex" }}><b style={{ color: "#8fd3a8", marginRight: 12 }}>{skip}</b> alerts you can skip</span>
          {next && <span style={{ display: "flex" }}><b style={{ color: "#ff9b42", marginRight: 12 }}>{next}d</b> to the next one</span>}
        </div>
      </div>
    ),
    size,
  );
}
