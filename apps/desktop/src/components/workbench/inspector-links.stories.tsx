import type { Meta, StoryObj } from "@storybook/react-vite";
import { MarkdownLinks } from "@/features/thread/markdown-links";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { inspectorLinks } from "./inspector-links";

function LinkExamples() {
  return <MarkdownLinks.Provider value={{ ...inspectorLinks, openThread: undefined, threadKey: "story" }}>
    <MessageMarkdown threadId="story" files={[]} text={[
      "[旧产物](sandbox:/mnt/data/report.html) · [本地图片](file://localhost/workspace/预览.png)",
      "[范围](src/main.ts#L10-L20) · [行列](src/main.ts:10:5) · [下载](reports/资料.zip)",
      "折叠过程中的路径：`src/main.ts:10:5` · [未知协议](unknown:example)",
    ].join("\n\n")} />
  </MarkdownLinks.Provider>;
}
export default { title: "Workbench/File links", component: LinkExamples } satisfies Meta<typeof LinkExamples>;
export const Collapsed: StoryObj<typeof LinkExamples> = {};
