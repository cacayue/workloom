import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_RUNTIME_MODE,
  RUNTIME_MODES,
  THREAD_ENV_MODES,
  type ServerSettings,
} from "@workloom/contracts";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import { ServerSettingsError } from "./errors.ts";

const trimmedString = Schema.String.pipe(
  Schema.decodeTo(
    Schema.String,
    SchemaTransformation.transform({
      decode: (value) => value.trim(),
      encode: (value) => value.trim(),
    }),
  ),
);

const trimmedNonEmptyString = trimmedString.check(
  Schema.makeFilter((value: string) => value.trim().length > 0, {
    expected: "a non-blank string",
  }),
);

const providerSlug = trimmedNonEmptyString.check(
  Schema.isMaxLength(64),
  Schema.isPattern(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
);

const DEFAULT_AUTOMATIC_GIT_FETCH_INTERVAL = 30_000;
const DEFAULT_PROVIDER_HEALTH_REFRESH_INTERVAL = 5 * 60_000;

const DEFAULT_SERVER_SETTINGS = {
  continueThreadsAfterRestart: false,
  worktreesDirectory: "",
  defaultModelSelection: null,
  defaultRuntimeMode: DEFAULT_RUNTIME_MODE,
  defaultThreadEnvMode: null,
  newWorktreesStartFromOrigin: true,
  defaultProjectScripts: [],
  providerInstances: {},
  textGenerators: {},
  secretProviders: {},
  automaticGitFetchInterval: DEFAULT_AUTOMATIC_GIT_FETCH_INTERVAL,
  providerHealthRefreshInterval: DEFAULT_PROVIDER_HEALTH_REFRESH_INTERVAL,
} satisfies ServerSettings & {
  readonly automaticGitFetchInterval: number;
  readonly providerHealthRefreshInterval: number;
};

type HostSettings = ServerSettings & Pick<
  typeof DEFAULT_SERVER_SETTINGS,
  "automaticGitFetchInterval" | "providerHealthRefreshInterval"
>;

const modelSelection = Schema.Struct({
  instanceId: providerSlug,
  model: trimmedNonEmptyString,
  options: Schema.optionalKey(Schema.Array(Schema.Struct({
    id: trimmedNonEmptyString,
    value: Schema.Union([trimmedNonEmptyString, Schema.Boolean]),
  }))),
});

const projectScript = Schema.Struct({
  id: trimmedNonEmptyString,
  name: trimmedNonEmptyString,
  command: trimmedNonEmptyString,
  runOnWorktreeCreate: Schema.Boolean,
  runOnSettle: Schema.optionalKey(Schema.Boolean),
  stopOnSettle: Schema.optionalKey(Schema.Boolean),
  async: Schema.optionalKey(Schema.Boolean),
  previewUrl: Schema.optionalKey(trimmedNonEmptyString),
  autoOpenPreview: Schema.optionalKey(Schema.Boolean),
});

const secretValue = Schema.Union([Schema.String, Schema.Struct({
  provider: trimmedNonEmptyString,
  reference: trimmedNonEmptyString,
})]);

const providerInstance = Schema.Struct({
  driver: providerSlug,
  displayName: Schema.optionalKey(trimmedNonEmptyString),
  accentColor: Schema.optionalKey(trimmedNonEmptyString),
  environment: Schema.optionalKey(Schema.Array(Schema.Struct({
    name: trimmedNonEmptyString.check(Schema.isPattern(/^[a-zA-Z_][a-zA-Z0-9_]*$/)),
    value: secretValue,
    sensitive: Schema.Boolean,
    valueRedacted: Schema.optionalKey(Schema.Boolean),
  }))),
  enabled: Schema.optionalKey(Schema.Boolean),
  config: Schema.optionalKey(Schema.Unknown),
});

const textGenerator = Schema.Struct({
  kind: Schema.Literals(["openaiCompatible", "anthropic"]),
  label: Schema.optionalKey(trimmedNonEmptyString),
  baseUrl: trimmedNonEmptyString.check(Schema.isMaxLength(2048), Schema.makeFilter((value: string) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password &&
      !url.search && !url.hash;
  })),
  apiKey: Schema.optionalKey(secretValue),
  enabled: Schema.optionalKey(Schema.Boolean),
});

const secretProvider = Schema.Struct({
  kind: trimmedNonEmptyString,
  label: trimmedNonEmptyString,
  config: Schema.optionalKey(Schema.Unknown),
});

const intervalMillis = Schema.Int.check(Schema.isGreaterThan(0));
const settingsFile = Schema.Struct({
  continueThreadsAfterRestart: Schema.optionalKey(Schema.Boolean),
  worktreesDirectory: Schema.optionalKey(trimmedString),
  defaultModelSelection: Schema.optionalKey(Schema.NullOr(modelSelection)),
  defaultRuntimeMode: Schema.optionalKey(Schema.Literals(RUNTIME_MODES)),
  defaultThreadEnvMode: Schema.optionalKey(Schema.NullOr(Schema.Literals(THREAD_ENV_MODES))),
  newWorktreesStartFromOrigin: Schema.optionalKey(Schema.Boolean),
  defaultProjectScripts: Schema.optionalKey(Schema.Array(projectScript)),
  providerInstances: Schema.optionalKey(Schema.Record(providerSlug, providerInstance)),
  textGenerators: Schema.optionalKey(Schema.Record(providerSlug, textGenerator)),
  secretProviders: Schema.optionalKey(Schema.Record(trimmedNonEmptyString, secretProvider)),
  automaticGitFetchInterval: Schema.optionalKey(intervalMillis),
  providerHealthRefreshInterval: Schema.optionalKey(intervalMillis),
});

const decodeSettingsFile = Schema.decodeUnknownSync(settingsFile);

export async function loadServerSettings(
  settingsPath = process.env.WORKLOOM_SETTINGS_PATH ?? join(homedir(), ".workloom", "settings.json"),
): Promise<HostSettings> {
  let contents: string;
  try {
    contents = await readFile(settingsPath, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { ...DEFAULT_SERVER_SETTINGS };
    }
    throw new ServerSettingsError({ operation: "read-file", settingsPath });
  }

  try {
    const loaded = decodeSettingsFile(JSON.parse(contents));
    const textGenerators = Object.fromEntries(
      Object.entries(loaded.textGenerators ?? {}).map(([id, config]) => [
        id,
        { apiKey: "", enabled: true, ...config },
      ]),
    );
    return { ...DEFAULT_SERVER_SETTINGS, ...loaded, textGenerators };
  } catch {
    throw new ServerSettingsError({ operation: "normalize", settingsPath });
  }
}
