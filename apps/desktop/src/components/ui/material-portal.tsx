import { createContext, useContext, type ComponentType, type PropsWithChildren } from "react";

export const WorkspaceMaterial = createContext(false);

// Mark the existing Base UI portal, not its positioner. Nested portals inherit
// React ownership even when their DOM roots are siblings.
export function MaterialPortal({ as: Portal, children, keepMounted }: PropsWithChildren<{
  as: ComponentType<PropsWithChildren<{ keepMounted?: boolean }>>;
  keepMounted?: boolean;
}>) {
  const workspace = useContext(WorkspaceMaterial);
  return <Portal {...(keepMounted && { keepMounted })} data-workspace-material={workspace ? "" : undefined}>{children}</Portal>;
}
