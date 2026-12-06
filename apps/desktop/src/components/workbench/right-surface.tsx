import { useTranslation } from "react-i18next";
import { useLayoutEffect, useRef } from "react";
import { ProviderDetailSurface } from "@/features/providers/provider-detail-surface";
import { ProvidersView } from "@/features/providers/providers-view";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { useQuery } from "@tanstack/react-query";
import { useUiStore } from "@/stores/ui-store";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { Kbd } from "../ui/kbd";
import { ResizeHandle } from "./resize-handle";
import { X } from "lucide-react";
import { DiagnosticError } from "./diagnostic-error";
import { HostOverview } from "./host-overview";

export function RightSurface({ modal, providerId, selectProvider, restoreFocus }: {
  modal?: boolean | undefined;
  restoreFocus: () => void;
  providerId: string | null;
  selectProvider: (id: string | null) => void;
}) {
  const open = useUiStore(s => s.rightSurfaceOpen);

  const { t } = useTranslation("workbench");
  const { data } = useQuery(providersQueryOptions());
  const selectedProvider = data?.providers.find(provider => provider.instanceId === providerId);
  const lastDetail = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    if (selectedProvider) {
      lastDetail.current = selectedProvider.instanceId;
    } else if (lastDetail.current !== null) {
      (document.getElementById(`provider-card-${lastDetail.current}`) ??
        document.getElementById("provider-list-heading"))?.focus();
      lastDetail.current = null;
      if (providerId !== null) selectProvider(null);
    }
  }, [open, selectedProvider, providerId, selectProvider]);
  const width = useUiStore(s => s.rightSurfaceWidth);
  const close = useUiStore(s => s.setRightSurfaceOpen);

  return (
    <aside
      id="right-surface"
      inert={!open} aria-hidden={!open || undefined}
      role={open && modal ? "dialog" : undefined} aria-modal={open && modal || undefined}
      aria-label={t("rightPanel")}
      style={{ width: open ? width : 0 }}
      className="motion-width relative z-10 flex min-h-0 max-w-full shrink-0 flex-col overflow-clip max-lg:absolute max-lg:inset-y-0 max-lg:right-0"
    >
      <div className="relative flex min-h-0 flex-1 flex-col border-l border-hairline bg-surface" style={{ width, maxWidth: "100dvw" }}>
        <ResizeHandle />
        <header className="flex h-9 shrink-0 items-center gap-2 border-b border-hairline px-3">
          <h2 className="flex-1 text-[13px] font-semibold">{selectedProvider ? t("detail") : t("overview")}</h2>
          <Kbd>⌘\</Kbd>
          <Tooltip content={t("closePanel")} side="bottom">
            <Button data-overlay-close size="iconSm" aria-label={t("closePanel")} onClick={() => {
              restoreFocus();
              close(false);
            }}>
              <X aria-hidden="true" />
            </Button>
          </Tooltip>
        </header>
        <div className="space-y-4 overflow-y-auto p-3">
          {selectedProvider
            ? <ProviderDetailSurface provider={selectedProvider} onBack={() => selectProvider(null)} />
            : <><HostOverview /><ProvidersView onSelect={selectProvider} renderError={(error, action) => <DiagnosticError error={error} action={action} />} /></>}
        </div>
      </div>
    </aside>
  );
}
