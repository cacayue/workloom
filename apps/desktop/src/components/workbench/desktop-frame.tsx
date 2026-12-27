import { Menu } from "@base-ui/react/menu";
import { Copy, Menu as MenuIcon, Minus, PanelBottomClose, Power, Square, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { windowActions, type WindowState, type DesktopBridge } from "@/lib/desktop";
import { StatusDot } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { SkipLinkTarget } from "./composer-skip-link";
import { Kbd } from "../ui/kbd";
import { popoverSurfaceClass } from "../ui/popover-surface";

export function DesktopWindow({ children }: { children: ReactNode }) {
  const bridge = window.workloomDesktop;
  const [state, set] = useState<WindowState>({ maximized: false, tray: false, running: "connecting", confirming: false });
  useEffect(() => {
    if (!bridge) return;
    const unsubscribe = bridge.onState(set);
    function external(event: MouseEvent) {
      const link = event.target instanceof Element && event.target.closest("a");
      if (!link || !["http:", "https:"].includes(link.protocol)) return;
      event.preventDefault();
      if (event.isTrusted) void bridge?.openExternal(link.href);
    }
    document.addEventListener("click", external, true);
    return () => { unsubscribe(); document.removeEventListener("click", external, true); };
  }, [bridge]);
  return bridge ? <DesktopFrame state={state} act={bridge.act}>{children}</DesktopFrame> : children;
}

const item = "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-ui outline-none data-highlighted:bg-hover";
const control = "w-10 rounded-none focus-visible:-outline-offset-2";

export function DesktopFrame({ state, act, children }: {
  state: WindowState; act: DesktopBridge["act"]; children: ReactNode;
}) {
  const { t } = useTranslation(["workbench", "settings"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const [skipTarget, setSkipTarget] = useState<HTMLDivElement | null>(null);
  const { maximized, running, confirming, tray } = state;
  const close = t(tray ? "trayClose" : "windowClose");
  const maximize = t(maximized ? "restoreWindow" : "maximize");
  const held = state.held ?? 0;
  const preparing = state.preparing ?? 0;
  const executing = typeof running === "number" ? running - held - preparing : 0;
  const status = typeof running === "number" ? [
    executing && t("runningThreads", { count: executing }),
    preparing && t("preparingThreads", { count: preparing }), held && t("heldThreads", { count: held }),
  ].filter(Boolean).join(" · ") : t(running === "offline" ? "windowOffline" : "windowChecking");
  const warning = typeof running === "number" ? [
    executing && t("quitWarning", { count: executing }),
    preparing && t("quitPreparing", { count: preparing }), held && t("quitHeld", { count: held }),
  ].filter(Boolean).join(" ") : t("quitUnknown");
  return <div className="group/workbench flex h-dvh min-w-0 flex-col overflow-hidden bg-canvas text-primary">
    <div className="relative top-8" ref={setSkipTarget} inert={running === "offline"} />
    <div className="flex h-8 shrink-0 select-none items-center border-b border-hairline">
      <Menu.Root>
        <Menu.Trigger aria-label={t("appMenu")} title={t("appMenu")} render={<Button size="icon" className="w-11 rounded-none focus-visible:-outline-offset-2" />}>
          <MenuIcon aria-hidden="true" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="z-30" align="start" sideOffset={4}>
            <Menu.Popup className={popoverSurfaceClass("w-64 p-1")} aria-label={t("appMenu")}>
              <div className="px-2.5 py-2 text-meta text-secondary">{t(tray ? "trayReady" : "trayMissing")}</div>
              <Menu.Separator className="my-1 border-t border-hairline" />
              <Menu.Item className={item} onClick={() => act(windowActions.close)}>
                <PanelBottomClose className="size-4 text-secondary" aria-hidden="true" />
                <span className="flex-1">{close}</span><Kbd>Ctrl+W</Kbd>
              </Menu.Item>
              <Menu.Item className={item} onClick={() => act(windowActions.quit)}>
                <Power className="size-4 text-secondary" aria-hidden="true" />
                <span className="flex-1">{t("quitApp")}</span><Kbd>Ctrl+Q</Kbd>
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      {status && <output className="ml-2 flex min-w-0 items-center gap-1.5 text-meta text-secondary">
        <StatusDot tone={executing ? "sage" : "amber"} pulse={running !== held} />
        <span className="truncate">{status}</span>
      </output>}
      {running === "offline" && <Button size="xs" onClick={() => act(windowActions.retry)}>{t("windowRetry")}</Button>}
      <div className="h-full min-w-4 flex-1 [-webkit-app-region:drag]" />
      <Button size="icon" className={control} aria-label={t("minimize")} title={t("minimize")} onClick={() => act(windowActions.minimize)}><Minus className="size-3.5" aria-hidden="true" /></Button>
      <Button size="icon" className={control} aria-label={maximize} title={maximize} onClick={() => act(windowActions.maximize)}>
        {maximized ? <Copy className="size-3.5" aria-hidden="true" /> : <Square className="size-3" aria-hidden="true" />}
      </Button>
      <Button size="icon" className="w-10 rounded-none hover:bg-danger-soft hover:text-danger focus-visible:-outline-offset-2"
        aria-label={close} title={close} onClick={() => act(windowActions.close)}><X aria-hidden="true" /></Button>
    </div>
    <div className="min-h-0 flex-1 [&>div]:h-full" inert={running === "offline"}>
      <SkipLinkTarget value={skipTarget}>{children}</SkipLinkTarget>
    </div>
    <Dialog open={confirming} title={t("quitTitle")} closeLabel={t("settings:close")}
      description={warning}
      initialFocus={cancel} onOpenChange={open => { if (!open) act(windowActions.cancel); }}>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" ref={cancel} onClick={() => act(windowActions.cancel)}>{t("quitCancel")}</Button>
        <Button variant="danger" onClick={() => act(windowActions.confirm)}>{t("quitConfirm")}</Button>
      </div>
    </Dialog>
  </div>;
}
