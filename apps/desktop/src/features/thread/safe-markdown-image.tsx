import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "react-i18next";
import { classifyLinkTarget, inferInspectorFileFormat, workspaceAssetUrl } from "@/lib/workspace-links";
import { AttachmentPreview } from "./attachment-preview";

import { ZoomableImage } from "./zoomable-image";

export function SafeMarkdownImage({ src, alt, threadId, zoomable }: { zoomable?: boolean; src: string; alt: string; threadId: string }) {
  const { t } = useTranslation("workbench");
  const [allowed, allow] = useState<string>();
  const url = URL.parse(src, window.location.origin);
  const target = classifyLinkTarget(src);
  let local: string | undefined;
  if (url?.origin === window.location.origin && /^\/api\/attachments\/[\w.-]+\/content$/.test(url.pathname)) local = url.pathname;
  else if (target.kind === "file" && !target.path.split("/").includes("..") && inferInspectorFileFormat(target.path) === "image" && threadId) local = workspaceAssetUrl(threadId, target.path, "workspace-image");
  else if (/^https:\/\//i.test(src) && url?.protocol === "https:") {
    if (allowed !== url.href) return <Button size="xs" onClick={() => allow(url.href)}>{t("loadExternalImage", { name: alt || url.hostname })}</Button>;
    local = url.href;
  }
  if (local && zoomable) return <ZoomableImage key={local} src={local} name={alt || src} />;
  if (local) return <AttachmentPreview key={local} item={{ kind: "image", src: local, name: alt || src }} />;
  return <span>{t("attBroken")} · {alt}</span>;
}
