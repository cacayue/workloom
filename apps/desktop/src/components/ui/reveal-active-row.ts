/** Keep focus in the input and never scroll the surrounding workspace. */
export function revealActiveRow(row: HTMLButtonElement | null) {
  const list = row?.closest<HTMLElement>("[data-option-scroll]");
  if (!row || !list) return;

  const reveal = () => {
    const bounds = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  };
  reveal();
  const observer = new ResizeObserver(reveal);
  observer.observe(list);
  return () => observer.disconnect();
}
