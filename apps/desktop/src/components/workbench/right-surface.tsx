import { ProviderDetailSurface } from "@/features/providers/provider-detail-surface";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { useQuery } from "@tanstack/react-query";
import { useUiStore } from "@/stores/ui-store";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { Kbd } from "../ui/kbd";
import { ResizeHandle } from "./resize-handle";
import { X } from "lucide-react";
import { HostOverview } from "./host-overview";

export function RightSurface() {
  const selectedProviderId = useUiStore(s => s.selectedProviderId);
  const selectProvider = useUiStore(s => s.selectProvider);
  const { data } = useQuery(providersQueryOptions());
  const selectedProvider = data?.providers.find(p => p.instanceId === selectedProviderId);
  const rightSurfaceOpen = useUiStore((s) => s.rightSurfaceOpen);
  const rightSurfaceWidth = useUiStore((s) => s.rightSurfaceWidth);
  const setRightSurfaceOpen = useUiStore((s) => s.setRightSurfaceOpen);

  if (!rightSurfaceOpen) {
    return null;
  }

  return (
    <aside
      style={{ width: rightSurfaceWidth }}
      className="max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-10 max-w-full md:relative flex min-h-0 shrink-0 flex-col border-l border-hairline bg-surface"
    >
      <ResizeHandle />
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-hairline px-3">
        <h2 className="flex-1 text-xs font-semibold">{selectedProvider ? "Provider 详情" : "运行概览"}</h2>
        <Kbd>⌘\</Kbd>
        <Tooltip content="关闭面板" side="bottom">
          <Button size="iconSm" aria-label="关闭面板" onClick={() => setRightSurfaceOpen(false)}>
            <X />
          </Button>
        </Tooltip>
      </header>
      <div className="overflow-auto p-3">
        {selectedProvider ? <ProviderDetailSurface provider={selectedProvider} onBack={() => selectProvider(null)} /> : (
          <>
            <HostOverview />
            <p className="mt-3 text-xs text-secondary">点选左侧实例查看完整能力。</p>
          </>
        )}
      </div>
    </aside>
  );
}
