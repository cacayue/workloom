import { useEffect, useRef, useState } from "react";
import type { ProviderLogin, ProviderLoginState } from "@workloom/contracts";
import { changeRejected } from "@/api/guarded-change";
import { api } from "@/api/orpc-client";
type Identity = Pick<ProviderLogin, "instanceId" | "owner" | "flow">;
export function useProviderLogin(
  instanceId: string,
  refresh: (id: string) => void,
) {
  const current = useRef<Identity | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [state, setState] = useState<ProviderLoginState>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const serial = useRef(0);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      const session = current.current;
      current.current = null;
      if (session)
        void api.providers
          .auth({ body: { ...session, action: "cancel" } })
          .catch(() => undefined);
    },
    [],
  );
  async function send(action: ProviderLogin["action"], response?: string) {
    if (action === "url" || action === "code") {
      current.current = {
        instanceId,
        owner: crypto.randomUUID(),
        flow: crypto.randomUUID(),
      };
      setState({ status: "starting" });
    }
    const identity = current.current;
    if (!identity) return;
    clearTimeout(timer.current);
    const request = ++serial.current;
    try {
      const result = await api.providers.auth({
        body: {
          ...identity,
          action,
          ...(response === undefined ? {} : { response }),
        },
      });
      if (identity !== current.current || serial.current !== request) return;
      setUnavailable(false);
      setState(result);
      if (["authenticated", "failed", "cancelled"].includes(result.status)) {
        current.current = null;
        if (result.status === "authenticated") refresh(instanceId);
      } else timer.current = setTimeout(() => void send("status"), 1200);
    } catch (error) {
      if (current.current !== identity || serial.current !== request) return;
      if ((action === "url" || action === "code") && changeRejected(error)) {
        current.current = null;
        setUnavailable(false);
        setState({ status: "failed" });
        return;
      }
      setUnavailable(true);
    }
  }
  return { state, send, unavailable };
}
