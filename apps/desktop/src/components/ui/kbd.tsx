import type { PropsWithChildren } from "react";
export function Kbd({ children }: PropsWithChildren) {
  return <kbd className="font-mono-code inline-flex items-center justify-center min-w-[19px] h-[18px] px-1 rounded-sm bg-kbd-bg border border-hairline text-[10px] text-muted leading-none">{children}</kbd>;
}
