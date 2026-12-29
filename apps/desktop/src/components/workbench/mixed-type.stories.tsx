import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SettingsSection, SettingsSwitchRow } from "@/components/ui/settings-primitives";
import { readingFontFamily } from "@/features/thread/reading-fonts";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import "./mixed-type.story.css";

const modes = ["前后对照", "当前", "候选"] as const;
const answer = `**已导出24张PNG图片**，共128 MB。原始文件仍保存在Workloom项目中，可以继续编辑，不会覆盖上次导出的版本。

## 在Windows和macOS之间同步设计稿时，怎样保留原始文件？

先在 Mac 上打开 Workloom，确认项目名称和版本号。再到Windows电脑上选中同一项目，检查同步记录里是否出现“已完成”。

### 核对文件与版本

- 设计稿：打开 \`Cover_v2.png\`，确认画布为1920 × 1080像素。
- 构建版本：将 \`v1.10.0-rc.10\` 与发布记录逐位核对。

**如果文件名相似**，请留意大写 I、小写 l 和数字 1。例如 \`Il1-01\` 和 \`Ill-01\` 是两个不同的编号。`;

function Comparison() {
  const [mode, setMode] = useState<typeof modes[number]>("前后对照");
  const [width, setWidth] = useState(320);
  const [zoom, setZoom] = useState(100);
  const [sync, setSync] = useState(true);
  return <main className="min-h-screen bg-canvas px-4 pb-10 text-primary">
    <header className="sticky top-0 z-10 mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 bg-canvas py-4">
      <fieldset className="flex gap-1" aria-label="对照方式">
        {modes.map(value => <Button key={value} variant={mode === value ? "secondary" : "ghost"}
          aria-pressed={mode === value} onClick={() => setMode(value)}>{value}</Button>)}
      </fieldset>
      <label className="flex items-center gap-3 text-ui tabular-nums">最大栏宽
        <input type="range" min="280" max="690" step="10" value={width} onChange={e => setWidth(e.target.valueAsNumber)} />
        {width}px
      </label>
      <fieldset className="flex gap-1" aria-label="内容缩放">
        {[100, 125, 150].map(value => <Button key={value} variant={zoom === value ? "secondary" : "ghost"}
          aria-pressed={zoom === value} onClick={() => setZoom(value)}>{value}%</Button>)}
        <Button onClick={() => { setWidth(320); setZoom(100); setMode("前后对照"); setSync(true); }}>重置</Button>
      </fieldset>
    </header>
    <div className={`mx-auto grid max-w-[1440px] gap-x-10 gap-y-7 ${mode === "前后对照" ? "min-[880px]:grid-cols-2" : ""}`}>
      {(["当前", "候选"] as const).map(label => mode !== "前后对照" && mode !== label ? null :
        <section key={label} aria-label={label} className="mx-auto w-full min-w-0" style={{ maxWidth: width * zoom / 100 }}>
          <h1 className="mb-5 text-ui text-secondary">{label}</h1>
          <div data-mixed-type={label} lang="zh-Hans" style={{ zoom: zoom / 100 }}>
            <div className="settings-center mb-7" style={{ fontFamily: label === "候选" ? readingFontFamily : undefined }}>
              <h2 className="mb-4 text-heading"><span>在不同设备之间</span><span>同步你的 Workloom 项目</span></h2>
              <SettingsSection title="跨设备同步与版本管理">
                <SettingsSwitchRow title="自动同步到Workloom云端" checked={sync} onCheckedChange={setSync}
                  description="仅在Wi-Fi网络下同步最近30天的设计稿。" />
              </SettingsSection>
            </div>
            <article style={{ fontFamily: readingFontFamily }} className="reply-prose [overflow-wrap:anywhere]">
              <MessageMarkdown text={answer} threadId="mixed-type" files={[]} />
            </article>
          </div>
        </section>)}
    </div>
  </main>;
}

export default { title: "Design-Only/Mixed Type", component: Comparison, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Comparison>;
export const Compare: StoryObj<typeof Comparison> = { name: "中英混排与断行" };
