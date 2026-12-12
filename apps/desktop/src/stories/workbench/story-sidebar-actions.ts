import { userEvent, within } from "storybook/test";
import { i18n } from "@/i18n/start";

export async function showThreadSidebar() {
  const ui = within(document.body);
  const toggle = await ui.findByRole("button", { name: i18n.t("sidebar") });
  if (toggle.getAttribute("aria-expanded") === "false") await userEvent.click(toggle);
  return within(document.getElementById("thread-sidebar")!);
}

export async function openProjectDraft(project: string) {
  const sidebar = await showThreadSidebar();
  await userEvent.click(await sidebar.findByRole("button", { name: i18n.t("newInProject", { project }) }));
  await within(document.body).findByRole("heading", { name: i18n.t("draftHeadingInProject", { project }) });
}
