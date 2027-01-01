import type { ReactNode } from "react";
import { useSettings } from "./use-settings";

export function SettingsContainer({
  render,
}: {
  render: (settings: ReturnType<typeof useSettings>) => ReactNode;
}) {
  return render(useSettings(true));
}
