// Run from the desktop Vite origin with two isolated Host threads named A and B.
import React, { act, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useConversationRead } from "../conversation-state";
import { useThreadStream } from "../use-thread-stream";

const same = (actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw Error(JSON.stringify({ actual, expected }));
};

export async function replay() {
  const sources = [];
  const client = new QueryClient();
  const native = window.EventSource;
  const priorAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.EventSource = class extends EventTarget {
    closes = 0;
    constructor() {
      super();
      sources.push(this);
    }
    close() {
      this.closes++;
    }
    frame(event) {
      this.dispatchEvent(
        new MessageEvent(event.type, { data: JSON.stringify(event) }),
      );
    }
  };
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const refreshes = [];
  let read;
  const onSnapshot = (value) => read?.(value.thread.title);
  function View({ id }) {
    const { snapshot, refresh } = useConversationRead(id, true, onSnapshot);
    const reload = useCallback(() => {
      refreshes.push(id);
      refresh();
    }, [id, refresh]);
    const { live, notices } = useThreadStream(id, true, reload);
    return JSON.stringify([
      snapshot?.thread.title,
      live?.streamingMessages[0]?.text,
      notices.map((n) => n.noticeId),
    ]);
  }
  const observe = () => JSON.parse(container.textContent);
  async function afterRead(action) {
    const arrived = new Promise((resolve) => {
      read = resolve;
    });
    await act(action);
    await act(async () => {
      await arrived;
    });
  }
  const mount = (id) =>
    afterRead(() =>
      root.render(
        <QueryClientProvider client={client}>
          <View id={id} />
        </QueryClientProvider>,
      ),
    );
  const ids = (id) => ({
    threadId: id,
    runId: "run-" + id,
    attemptId: "attempt-" + id,
  });
  function frames(source, id) {
    source.frame({
      type: "live.snapshot",
      snapshot: {
        ...ids(id),
        providerId: "codex",
        phase: "responding",
        startedAt: "2026-11-30T00:00:00Z",
        toolCalls: [],
        pendingRequests: [],
        streamingMessages: [
          {
            messageId: id,
            providerTurnId: id,
            role: "assistant",
            text: "content-" + id,
          },
        ],
      },
    });
    for (let i = 0; i < 2; i++)
      source.frame({
        type: "live.notice",
        threadId: id,
        notice: {
          noticeId: "notice-" + id,
          level: "info",
          source: "runtime",
          title: id,
          message: id,
        },
      });
  }
  let result;
  try {
    await mount("A");
    const a = sources.at(-1);
    await act(() => {
      a.onopen();
      frames(a, "A");
    });
    same(observe(), ["initial-A", "content-A", ["notice-A"]]);
    same(refreshes, []);
    await act(() => a.onerror());
    same(observe(), ["initial-A", null, ["notice-A"]]);
    const renamed = await fetch("/api/threads/A/title", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "restored-A" }),
    });
    if (!renamed.ok) throw Error(await renamed.text());
    await afterRead(() => a.onopen());
    same(observe(), ["restored-A", null, ["notice-A"]]);
    await mount("B");
    await act(() => frames(sources.at(-1), "B"));
    const expected = ["initial-B", "content-B", ["notice-B"]];
    same(observe(), expected);
    await act(() => {
      frames(a, "A");
      a.frame({ type: "live.terminal", ...ids("A") });
      a.onerror();
      a.onopen();
    });
    same(observe(), expected);
    same(refreshes, ["A"]);
    result = { visible: observe(), refreshes };
  } finally {
    await act(() => root.unmount());
    container.remove();
    client.clear();
    window.EventSource = native;
    globalThis.IS_REACT_ACT_ENVIRONMENT = priorAct;
  }
  for (const source of sources) same(source.closes, 1);
  return result;
}
