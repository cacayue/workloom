import type { ReactNode } from "react";
export type Choice = {
  id: string;
  label: string;
  detail?: string | undefined;
  icon: ReactNode;
};
export function move(rows: Choice[], active: string | null, step: number) {
  const ids = rows.map((row) => row.id);
  const i = ids.indexOf(active ?? "");
  return ids[i < 0 ? (step > 0 ? 0 : ids.length - 1) : (i + step + ids.length) % ids.length] ?? null;
}
