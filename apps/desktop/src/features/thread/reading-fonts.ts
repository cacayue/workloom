// Match the workbench settings stack so Linux can resolve CJK prose by family
// instead of asking the sandbox font service about each missing character.
export const readingFontFamily = '"Inter Variable", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

// Linux resolves each size and weight through the sandbox font service. Use the
// localized UI label to resolve prose and inline-code fonts without opening a thread.
export function prepareReadingFonts(label: string) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return;
  const family = readingFontFamily;
  for (const font of [
    `13.5px ${family}`, `15px ${family}`, `bold 15px ${family}`, '13.5px "JetBrains Mono Variable", ui-monospace, monospace',
  ]) {
    context.font = font;
    context.measureText(label);
  }
}
