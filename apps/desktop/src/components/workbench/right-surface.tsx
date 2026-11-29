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
import { HostOverview } from "./host-overview";

export function RightSurface({ providerId, selectProvider, restoreFocus }: {
  restoreFocus: () => void;
  providerId: string | null;
  selectProvider: (id: string | null) => void;
}) {
  const open = useUiStore(s => s.rightSurfaceOpen);
  return open ? <SurfaceContent restoreFocus={restoreFocus} providerId={providerId} selectProvider={selectProvider} /> : null;
}

function SurfaceContent({ providerId, selectProvider, restoreFocus }: Parameters<typeof RightSurface>[0]) {
  const { data } = useQuery(providersQueryOptions());
  const selectedProvider = data?.providers.find(provider => provider.instanceId === providerId);
  const lastDetail = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (selectedProvider) {
      lastDetail.current = selectedProvider.instanceId;
    } else if (lastDetail.current !== null) {
      (document.getElementById(`provider-card-${lastDetail.current}`) ??
        document.getElementById("provider-list-heading"))?.focus();
      lastDetail.current = null;
      if (providerId !== null) selectProvider(null);
    }
  }, [selectedProvider, providerId, selectProvider]);
  const width = useUiStore(s => s.rightSurfaceWidth);
  const close = useUiStore(s => s.setRightSurfaceOpen);

  return (
    <aside
      id="right-surface"
      aria-label="右侧 Surface"
      style={{ width }}
      className="relative z-10 flex min-h-0 max-w-full shrink-0 flex-col border-l border-hairline bg-surface max-lg:absolute max-lg:inset-y-0 max-lg:right-0"
    >
      <ResizeHandle />
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-hairline px-3">
        <h2 className="flex-1 text-[13px] font-semibold">{selectedProvider ? "Provider 详情" : "运行概览"}</h2>
        <Kbd>⌘\</Kbd>
        <Tooltip content="关闭面板" side="bottom">
          <Button size="iconSm" aria-label="关闭面板" onClick={() => {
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
          : <><HostOverview /><ProvidersView onSelect={selectProvider} /></>}
      </div>
    </aside>
  );
}
