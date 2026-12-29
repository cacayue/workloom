import { MaterialPortal } from "@/components/ui/material-portal";
import { Popover } from "@base-ui/react/popover";
import { ListCollapse, X } from "lucide-react";
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";
import { CopyText } from "./code-block";

type Detail = { title: string; content: ReactNode; copy?: string };
type AnchoredDetail = Detail & { id: string; anchor: RefObject<HTMLDivElement | null> };
const DetailHandle = createContext<ReturnType<typeof Popover.createHandle<AnchoredDetail>> | null>(null);

function resetDetailScroll(body: HTMLDivElement | null) {
  body?.parentElement?.scrollTo({ top: 0, behavior: "instant" });
}

export function InsightDetailScope({ children, visible = true, authorized = true }: { children: ReactNode; visible?: boolean; authorized?: boolean }) {
  const { t } = useTranslation("workbench");
  const [handle] = useState(() => Popover.createHandle<AnchoredDetail>());
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!visible || !authorized) handle.close();
  }, [handle, visible, authorized]);
  return <DetailHandle.Provider value={handle}>
    {children}
    <Popover.Root handle={handle}>
      {({ payload }) => visible && authorized && <MaterialPortal as={Popover.Portal}>
        <Popover.Positioner anchor={payload?.anchor} side="left" align="start" sideOffset={10} collisionPadding={12}
          collisionAvoidance={{ side: "flip", align: "shift", fallbackAxisSide: "end" }}
          positionMethod="fixed" className="z-50">
          <Popover.Popup ref={popup} initialFocus={popup} data-insight-popover="" className={popoverSurfaceClass(
            "max-h-[min(70dvh,var(--available-height))] w-[25rem] max-w-[calc(100vw-1.5rem)] overflow-auto overscroll-contain bg-elevated text-body",
          )}>
            <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-hairline bg-elevated px-3 py-2">
              <Popover.Title className="min-w-0 flex-1 break-words text-section">{payload?.title}</Popover.Title>
              {payload?.copy && <CopyText key={payload.copy} text={payload.copy} label={t("reviewCopyDetail")} />}
              <Popover.Close render={<Button size="iconSm" aria-label={t("reviewCloseDetail")} />}><X aria-hidden="true" /></Popover.Close>
            </header>
            <div key={payload?.id} ref={resetDetailScroll} className="space-y-3 p-3 [overflow-wrap:anywhere]">
              {payload?.content}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </MaterialPortal>}
    </Popover.Root>
  </DetailHandle.Provider>;
}

// One native detail button; the optional navigation action is its sibling.
export function InsightDetailRow({ detail, children, action, id: rowId }: {
  detail: Detail; children: ReactNode; action?: ReactNode; id?: string;
}) {
  const { t } = useTranslation("workbench");
  const id = useId();
  const anchor = useRef<HTMLDivElement>(null);
  const handle = useContext(DetailHandle)!;
  return <div ref={anchor} data-insight-row={rowId ?? ""} className="relative isolate min-w-0">
    <Popover.Trigger handle={handle} id={id} payload={{ ...detail, id, anchor }}
      render={<Button className="h-auto min-h-9 w-full justify-start gap-2 whitespace-normal px-2 py-1.5 text-left text-body font-normal text-primary aria-expanded:bg-active"
        title={t("reviewOpenDetail", { title: detail.title })} />}
      onContextMenu={event => { event.preventDefault(); handle.open(id); }}
      onKeyDown={event => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          event.preventDefault();
          handle.open(id);
        }
      }}>
      <span className={cn("min-w-0 flex-1", action && "mr-6")}>{children}</span>
      <ListCollapse aria-hidden="true" className="shrink-0 text-secondary" />
    </Popover.Trigger>
    {action && <span className="absolute right-8 top-1/2 z-10 flex -translate-y-1/2">{action}</span>}
  </div>;
}
