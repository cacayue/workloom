import { Dialog } from "../ui/dialog";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { directoryBrowseResultSchema, projectsContract } from "@workloom/contracts";
import { useEffect, useState, useRef, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { project } from "@/stories/workbench/story-data";
import { defaultSlashCommands } from "@/features/thread/composer-trigger";
import { Button } from "../ui/button";
import { AddProjectPalette } from "./add-project-palette";

import { TiptapComposer, type ComposerFocusHandle } from "@/features/thread/tiptap-composer";

function useCopy() {
  const { i18n } = useTranslation();
  return (zh: string, en: string) => (i18n.language.startsWith("en") ? en : zh);
}

const root = "/home/dev/Tools";
const longName = "AvMagpie-desktop-integration-and-accessibility-review-2027-release";
const tree: Record<string, string[]> = {
  "/": ["home"],
  "/home": ["dev"],
  "/home/dev": ["Tools"],
  [root]: [
    "AvMagpie",
    "MyAgent",
    "LegacyBilling",
    "A",
    "B",
    "Restricted",
    "Partial",
    longName,
    ...Array.from({ length: 10 }, (_, i) => "workspace-" + (i + 1)),
  ],
  [root + "/A"]: ["Only-A"],
  [root + "/B"]: ["Only-B"],
  [root + "/Partial"]: ["Visible"],
};
const projects = projectsContract.list["~orpc"].outputSchema!.parse(
  ["MyAgent", "LegacyBilling"].map((name, i) => ({
    ...project,
    name,
    id: "project-" + i,
    workspaceRoot: root + "/" + name,
    status: i ? "archived" : "active",
  })),
);
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
type ProjectProps = ComponentProps<typeof AddProjectPalette>;
function ProjectScene({
  view = "sources",
  leaf = "",
  fail = false,
}: {
  view?: ProjectProps["initialView"];
  leaf?: string;
  fail?: boolean;
}) {
  const l = useCopy();
  const [open, show] = useState(true);
  const [receipt, record] = useState("");
  const attempts = useRef(0);
  const denied = useRef(true);
  const [browse] = useState<ProjectProps["browse"]>(() => async (input = root) => {
    const path = input.replace(/^~(?=\/|$)/, root);
    await wait(path === root + "/A" ? 3200 : 250);
    const parent = path === "/" ? null : path.slice(0, path.lastIndexOf("/")) || "/";
    const exists = Object.hasOwn(tree, path) || (!!parent && tree[parent]?.includes(path.split("/").at(-1)!));
    const restricted = path === root + "/Restricted" && denied.current;
    if (restricted) denied.current = false;
    return directoryBrowseResultSchema.parse({
      status: restricted ? "unreadable" : exists ? "ready" : "missing",
      currentPath: path,
      canonicalPath: path,
      parentPath: parent,
      separator: "/",
      defaultRoot: root,
      projectsRoot: root,
      incomplete: path === root + "/Partial",
      entries: (tree[path] ?? []).map((name) => ({
        name,
        fullPath: (path === "/" ? "" : path) + "/" + name,
      })),
    });
  });
  return (
    <main className="flex min-h-screen bg-surface text-sm text-primary">
      <aside className="w-52 shrink-0 border-r border-hairline p-3 max-sm:w-32">
        <div className="flex items-center justify-between text-xs text-secondary">
          {l("项目", "Projects")}
          <Button
            size="icon"
            aria-label={l("添加项目", "Add project")}
            onClick={() => {
              record("");
              show(true);
            }}
          >
            <Plus />
          </Button>
        </div>
        MyAgent
      </aside>
      <output className="min-w-0 break-all p-5">{receipt}</output>
      {open && (
        <AddProjectPalette
          initialView={view}
          initialPath={root + "/" + leaf}
          projects={projects}
          browse={browse}
          close={() => show(false)}
          settings={(id) => {
            record(
              l("设置 · 归档项目", "Settings · Archived") +
                " / " +
                projects.find((p) => p.id === id)?.name +
                " · " +
                id,
            );
            show(false);
          }}
          submit={async (request) => {
            await wait(900);
            if (fail && attempts.current++ === 0) throw Error("offline");
            record(
              l("离线预览 · ", "Offline preview · ") +
                (request.mode === "register"
                  ? request.workspaceRoot
                  : request.parentDir + "/" + request.name + " · Git " + (request.initGit ? "✓" : "−")),
            );
            show(false);
          }}
        />
      )}
    </main>
  );
}
const files = projectsContract.searchFiles["~orpc"].outputSchema!.parse({
  items: [
    "README.md",
    "PLAN.md",
    "src/index.ts",
    "src/palette.tsx",
    "docs/design.md",
    "docs/roadmap.md",
    "packages/desktop/src/" + longName + ".tsx",
    "scripts/build.ts",
  ].map((path) => ({ path })),
});
type Entry = "main" | "desk" | "member" | "assistant";
function InputScene({ entry, top = false, prefix = "@" }: { entry: Entry; top?: boolean; prefix?: string }) {
  const l = useCopy();
  const { t } = useTranslation("workbench");
  const [refresh, setRefresh] = useState<"ready" | "loading" | "error">("ready");
  const [picker, setPicker] = useState(false);
  const [reverse, flip] = useState(false);
  const [removed, remove] = useState(false);
  const [receipt, record] = useState("");
  const labels = {
    main: l("主会话", "Conversation"),
    desk: l("工作台", "Desk"),
    member: l("成员追问", "Member follow-up"),
    assistant: l("配置助手", "Configuration assistant"),
  };
  const focus = useRef<ComposerFocusHandle>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => focus.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);
  const [query, setQuery] = useState("");
  const available = files.items.filter(
    ({ path }) => (!removed || path !== "README.md") && path.toLowerCase().includes(query.toLowerCase()),
  );
  const commands = defaultSlashCommands(t).filter((c) => !removed || c.id !== "clear");
  const skills = ["build", "verify", "workloom-ui-design"].filter((name) => !removed || name !== "build");
  const draft = prefix === "/" ? prefix : l("请检查 ", "Review ") + prefix;
  return (
    <main className="flex min-h-screen flex-col bg-surface p-4 text-sm text-primary">
      <div className="mx-auto flex w-full max-w-[640px] flex-wrap items-center gap-1 text-xs text-secondary">
        {l("离线数据", "Offline data")}
        <Button size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => flip(!reverse)}>
          {l("倒序", "Reverse")}
        </Button>
        <Button size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => remove(!removed)}>
          {removed ? l("恢复 A", "Restore A") : l("移除 A", "Remove A")}
        </Button>
        <Button size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => setRefresh("loading")}>
          {l("加载", "Load")}
        </Button>
        <Button size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => setRefresh("error")}>
          {l("失败", "Fail")}
        </Button>
        <Button size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => setRefresh("ready")}>
          {l("完成", "Ready")}
        </Button>
      </div>
      <div className={"mx-auto w-full max-w-[640px] " + (top ? "mt-6" : "mt-auto")}>
        <TiptapComposer
          editorRef={focus}
          inputLabel={labels[entry]}
          footerLeft={labels[entry]}
          initialText={draft}
          inlineReferences
          referenceOnly={entry === "assistant"}
          fileState={
            refresh === "error"
              ? { status: "error", message: l("读取失败", "Read failed") }
              : refresh === "loading"
                ? { status: "loading" }
                : available.length
                  ? { status: "ready", items: reverse ? available.reverse() : available }
                  : { status: "empty" }
          }
          onQueryFiles={setQuery}
          onRetryFiles={() => setRefresh("ready")}
          presetMentions={
            entry === "assistant" && !removed
              ? [
                  {
                    kind: "preset",
                    id: "reviewer",
                    name: l("代码审查员", "Code reviewer"),
                    status: "ready",
                    description: l("只读", "Read only"),
                  },
                ]
              : []
          }
          crewMentions={
            entry === "assistant"
              ? [
                  {
                    kind: "crew",
                    id: "design",
                    name: l("设计团队", "Design team"),
                    status: "ready",
                    description: "",
                    presetCount: 3,
                  },
                ]
              : []
          }
          commands={
            entry === "assistant" || entry === "member" ? [] : reverse ? commands.reverse() : commands
          }
          skills={
            entry === "member"
              ? []
              : (reverse ? skills.reverse() : skills).map((name) => ({
                  name,
                  description: l("技能", "Skill"),
                  scope: "project",
                  path: ".agents/skills/" + name + "/SKILL.md",
                }))
          }
          onSlashCommand={(command) => {
            if (command.id === "model") setPicker(true);
            else record(command.name);
          }}
          onSubmit={() => record(l("模拟发送", "Simulated send"))}
        />
        {picker && (
          <Dialog
            open
            size="sm"
            onOpenChange={setPicker}
            title={l("选择模型", "Choose model")}
            closeLabel={l("关闭", "Close")}
          >
            {["Standard", "Fast"].map((model) => (
              <Button
                key={model}
                variant="outline"
                onClick={() => {
                  record(l("模拟模型 · ", "Offline model · ") + model);
                  setPicker(false);
                }}
              >
                {model}
              </Button>
            ))}
          </Dialog>
        )}
        <output className="block min-h-6 pt-1 text-xs text-secondary">{receipt}</output>
      </div>
    </main>
  );
}
export default { title: "Design-Only/Palette V1", parameters: { layout: "fullscreen" } } satisfies Meta;
type Story = StoryObj;
export const Sources: Story = { render: () => <ProjectScene /> };
export const Browse: Story = { render: () => <ProjectScene view="browse" /> };
export const Empty: Story = { render: () => <ProjectScene view="browse" leaf="AvMagpie/" /> };
export const NewProject: Story = { render: () => <ProjectScene view="new" /> };
export const CreateRetry: Story = { render: () => <ProjectScene view="browse" leaf="Studio" fail /> };
export const Race: Story = { render: () => <ProjectScene view="browse" leaf="A/" /> };
export const Restricted: Story = { render: () => <ProjectScene view="browse" leaf="Restricted/" /> };
export const Partial: Story = { render: () => <ProjectScene view="browse" leaf="Partial/" /> };
export const LongPath: Story = { render: () => <ProjectScene view="browse" leaf={longName + "/"} /> };
export const Main: Story = { render: () => <InputScene entry="main" /> };
export const Desk: Story = { render: () => <InputScene entry="desk" /> };
export const Member: Story = { render: () => <InputScene entry="member" top /> };
export const Assistant: Story = { render: () => <InputScene entry="assistant" /> };
export const Commands: Story = { render: () => <InputScene entry="main" prefix="/" /> };
export const Skills: Story = { render: () => <InputScene entry="assistant" prefix="$" /> };
