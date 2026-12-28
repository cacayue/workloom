// Match the workbench settings stack so Linux can resolve CJK prose by family
// instead of asking the sandbox font service about each missing character.
export const readingFontFamily = '"Inter Variable", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

// Linux resolves each weight through the sandbox font service. Match the
// transcript, reply-typography.css and footer controls, one face per idle turn.
export function prepareReadingFonts() {
  const fonts = [
    `13.5px ${readingFontFamily}`,
    `420 15px ${readingFontFamily}`,
    `500 12px ${readingFontFamily}`,
    `600 15px ${readingFontFamily}`,
    `15px ${readingFontFamily}`,
    '13.5px "JetBrains Mono Variable", ui-monospace, monospace',
  ];
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return;
  const prepareNext = () => {
    const font = fonts.shift();
    if (!font) return;
    context.font = font;
    // The interface language can change during startup. Never read a thread.
    context.measureText("国Ag");
    if (fonts.length) task = requestIdleCallback(prepareNext);
  };
  let task = requestIdleCallback(prepareNext);
  return () => cancelIdleCallback(task);
}
