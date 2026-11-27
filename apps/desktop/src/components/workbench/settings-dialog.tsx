import { useUiStore } from "@/stores/ui-store";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Kbd } from "../ui/kbd";
import { HostOverview } from "./host-overview";
export function SettingsDialog() {
  const settingsOpen = useUiStore((s) => s.settingsOpen);
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen);
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  return (
    <Dialog
      title="工作台设置"
      description="外观、本机 Host 与键盘快捷键。"
      open={settingsOpen}
      onOpenChange={setSettingsOpen}
    >
      <section>
        <h3 className="mb-2 text-sm font-semibold">外观主题</h3>
        <div className="flex gap-2">
          {(["dark", "light"] as const).map((t) => (
            <Button key={t} variant={theme === t ? "ink" : "outline"} aria-pressed={theme === t} onClick={() => setTheme(t)}>
              {t === "dark" ? "Orca Dark" : "T3 Light"}
            </Button>
          ))}
        </div>
      </section>
      <HostOverview />
      <section className="space-y-2 text-xs text-secondary">
        <h3 className="font-semibold">快捷键</h3>
        <p>切换对话侧栏　<Kbd>⌘B</Kbd> / <Kbd>Ctrl+B</Kbd></p>
        <p>新建对话　<Kbd>⌘N</Kbd> / <Kbd>Ctrl+N</Kbd></p>
        <p>
          切换右侧面板　<Kbd>⌘\</Kbd> / <Kbd>Ctrl+\</Kbd>
        </p>
        <p>
          关闭弹窗　<Kbd>Esc</Kbd>
        </p>
      </section>
    </Dialog>
  );
}
