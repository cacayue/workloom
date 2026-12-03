import type { Meta, StoryObj } from "@storybook/react-vite";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { Button } from "./button";
import { AnimatedHeight, MotionChip, MotionMenuHighlight, MotionPopup } from "./motion";

function MotionPrimitivesDemo() {
  const [trayOpen, setTrayOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(true);
  const [active, setActive] = useState(0);
  const [chips, setChips] = useState(["composer.tsx", "motion.tsx", "draft-store.ts"]);
  const items = ["src/features/thread/composer.tsx", "src/components/ui/motion.tsx", "packages/contracts/src/index.ts"];

  return (
    <div className="mx-auto max-w-[520px] space-y-4 p-4 text-[13px] text-primary">
      <div className="flex flex-wrap gap-2">
        <Button size="xs" variant="outline" onClick={() => setTrayOpen(v => !v)}>
          {trayOpen ? "收起托盘" : "展开托盘"}
        </Button>
        <Button size="xs" variant="outline" onClick={() => setMenuOpen(v => !v)}>
          {menuOpen ? "关闭浮层" : "打开浮层"}
        </Button>
        <Button size="xs" variant="outline" onClick={() => setChips(list => [...list, `file-${list.length + 1}.ts`])}>
          添加胶囊
        </Button>
      </div>

      <AnimatedHeight open={trayOpen}>
        <div className="rounded-lg border border-hairline bg-surface p-2.5">
          <div className="flex flex-wrap gap-1.5">
            <AnimatePresence initial={false}>
              {chips.map(chip => (
                <MotionChip
                  key={chip}
                  className="inline-flex items-center gap-1 rounded border border-hairline bg-subtle px-2 py-0.5 font-mono-code text-[12px]"
                >
                  <span>@{chip}</span>
                  <button
                    type="button"
                    aria-label={`移除 ${chip}`}
                    onClick={() => setChips(list => list.filter(x => x !== chip))}
                    className="inline-grid size-4 place-items-center rounded text-muted hover:text-primary"
                  >
                    ×
                  </button>
                </MotionChip>
              ))}
            </AnimatePresence>
          </div>
        </div>
      </AnimatedHeight>

      <MotionPopup open={menuOpen} className="rounded-lg border border-hairline bg-surface p-1 shadow-[var(--popover-shadow)]">
        <ul aria-label="候选文件" className="space-y-0.5">
          {items.map((item, index) => (
            <li key={item}>
              <button
                type="button"
                aria-pressed={active === index}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onClick={() => setActive(index)}
                className="relative flex w-full items-center rounded-md px-2.5 py-1.5 text-left font-mono-code text-[12px]"
              >
                {active === index && <MotionMenuHighlight layoutId="demo-menu-highlight" />}
                <span className="relative z-10 truncate">{item}</span>
              </button>
            </li>
          ))}
        </ul>
      </MotionPopup>
    </div>
  );
}

const meta = {
  title: "UI/MotionPrimitives",
  component: MotionPrimitivesDemo,
} satisfies Meta<typeof MotionPrimitivesDemo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {};
