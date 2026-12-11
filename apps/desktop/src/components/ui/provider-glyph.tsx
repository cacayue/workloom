const paths: Record<string, string> = {
  codex: "m7 6-5 6 5 6m10-12 5 6-5 6m-3-15-4 18",
  claude: "M12 2v20M2 12h20M5 5l14 14M5 19 19 5M8 3l8 18M3 16l18-8",
  pi: "M3 7h18M8 7l-2 12m10-12-1 10q0 4 5 1",
  antigravity: "m3 18 9-14 9 14-9-5z",
};

export function ProviderGlyph({ driver, className }: { driver: string | undefined; className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[driver ?? ""] ?? "m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 5 8-5M12 13v8"} />
  </svg>;
}
