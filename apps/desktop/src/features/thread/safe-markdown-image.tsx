import { useTranslation } from "react-i18next";
import { AttachmentPreview } from "./attachment-preview";

export function SafeMarkdownImage({ src, alt, threadId }: { src: string; alt: string; threadId: string }) {
  const { t } = useTranslation("workbench");
  const url = URL.parse(src, window.location.origin);
  let local: string | undefined;
  if (url?.origin === window.location.origin && /^\/api\/attachments\/[\w.-]+\/content$/.test(url.pathname)) local = url.pathname;
  else if (/^(?:[\w -]+\/)*[\w .-]+\.(?:png|jpe?g|gif|webp)$/i.test(src) && threadId) local = "/api/threads/" + encodeURIComponent(threadId) + "/workspace-image?path=" + encodeURIComponent(src);
  else if (/^https:\/\//i.test(src) && url?.protocol === "https:") local = url.href;
  if (local) return <AttachmentPreview key={local} item={{ kind: "image", src: local, name: alt || src }} />;
  return <span>{t("attBroken")} · {alt}</span>;
}
