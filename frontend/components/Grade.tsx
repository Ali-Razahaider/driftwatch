export function Grade({ grade, size = "sm" }: { grade?: string; size?: "sm" | "lg" }) {
  const color: Record<string, string> = { A: "bg-green text-white", B: "bg-[#3f8f4e] text-white", C: "bg-[#b7860f] text-white", D: "bg-orange text-white", F: "bg-red text-white" };
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-md font-board font-semibold ${color[grade || ""] || "bg-line text-ink-2"} ${size === "lg" ? "h-14 w-14 text-4xl" : "h-7 w-7 text-lg"}`}
      aria-label={`Grade ${grade}`}
    >
      {grade || "–"}
    </span>
  );
}
