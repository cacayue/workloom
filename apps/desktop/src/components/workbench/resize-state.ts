const activeResizeSources = new Set<"pointer" | "window">();

export function setDocumentResizing(source: "pointer" | "window", active: boolean) {
  if (active) activeResizeSources.add(source);
  else activeResizeSources.delete(source);
  if (activeResizeSources.size > 0) document.documentElement.dataset.resizing = "true";
  else delete document.documentElement.dataset.resizing;
}
