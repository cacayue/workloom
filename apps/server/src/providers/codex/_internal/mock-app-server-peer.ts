import * as NodeFs from "node:fs";
import * as NodeOS from "node:os";

const [mode, ...restArgs] = process.argv.slice(2);

let sawInitialize = false;
let sawInitialized = false;
let keepAliveTimer: ReturnType<typeof setInterval> | undefined;

const writeMessage = (message: unknown): void => {
  process.stdout.write(`${JSON.stringify(message)}\n`);
};

const respond = (id: number | string, result: unknown): void => {
  writeMessage({ id, result });
};

const respondError = (id: number | string, code: number, message: string): void => {
  writeMessage({
    id,
    error: { code, message },
  });
};

const emitReady = (): void => {
  writeMessage({
    method: "warning",
    params: { message: "peer-ready" },
  });
};

const handleMessage = (message: Record<string, unknown>): void => {
  const method = message.method;
  if (typeof method !== "string") {
    return;
  }

  if (mode === "crash") {
    const exitCode = Number(restArgs[0] ?? 1);
    const marker = restArgs[1] ?? "crash-marker";
    process.stderr.write(`Error: peer-crash-${marker}\n    at mockPeer (mock:1:1)\n`, () => {
      process.exit(exitCode);
    });
    return;
  }

  switch (method) {
    case "initialize": {
      const params = message.params as
        | { readonly clientInfo?: { readonly name?: unknown } }
        | undefined;
      if (typeof params?.clientInfo?.name !== "string") {
        if (message.id !== undefined) {
          respondError(message.id as number | string, -32602, "Missing clientInfo.name");
        }
        return;
      }
      sawInitialize = true;
      const platform = NodeOS.platform();
      respond(message.id as number | string, {
        userAgent: "mock-codex-app-server",
        codexHome: process.cwd(),
        platformFamily: platform === "win32" ? "windows" : "unix",
        platformOs: platform === "darwin" ? "macos" : platform,
      });
      return;
    }
    case "initialized": {
      if ("id" in message) {
        return;
      }
      if (!sawInitialize) {
        return;
      }
      sawInitialized = true;
      return;
    }
    case "account/read": {
      if (mode === "handshake" && (!sawInitialize || !sawInitialized)) {
        respondError(message.id as number | string, -32002, "Handshake incomplete");
        return;
      }
      respond(message.id as number | string, {
        account: { type: "apiKey" },
        requiresOpenaiAuth: false,
      });
      return;
    }
    default: {
      if (message.id !== undefined) {
        respondError(message.id as number | string, -32601, `Unhandled request: ${method}`);
      }
    }
  }
};

if (mode === "graceful-term") {
  const markerFile = restArgs[0];
  if (!markerFile) {
    throw new Error("graceful-term requires markerFile argument");
  }
  keepAliveTimer = setInterval(() => {}, 60_000);
  process.on("SIGTERM", () => {
    NodeFs.writeFileSync(markerFile, "SIGTERM\n", "utf8");
    if (keepAliveTimer !== undefined) {
      clearInterval(keepAliveTimer);
    }
    process.exit(0);
  });
  emitReady();
} else if (mode === "ignore-term") {
  const markerFile = restArgs[0];
  if (!markerFile) {
    throw new Error("ignore-term requires markerFile argument");
  }
  keepAliveTimer = setInterval(() => {}, 60_000);
  process.on("SIGTERM", () => {
    NodeFs.appendFileSync(markerFile, "SIGTERM\n", "utf8");
  });
  emitReady();
}

let remainder = "";

process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  remainder += chunk;
  const lines = remainder.split("\n");
  remainder = lines.pop() ?? "";

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }
    handleMessage(JSON.parse(trimmed) as Record<string, unknown>);
  }
});

process.stdin.on("end", () => {
  if (mode !== "ignore-term" && mode !== "graceful-term") {
    if (keepAliveTimer !== undefined) {
      clearInterval(keepAliveTimer);
    }
    process.exit(0);
  }
});
