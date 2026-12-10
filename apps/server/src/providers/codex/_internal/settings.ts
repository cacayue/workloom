import { parseLaunchArgs } from "@workloom/provider-core";
import * as Schema from "effect/Schema";
import { SchemaTransformation } from "effect";
import { expandHomePath } from "./launch.ts";
import { join } from "node:path";
import { homedir } from "node:os";
import type { ServerProvider, CodexSettings } from "@workloom/contracts";

const trimmedString = Schema.String.pipe(
    Schema.decodeTo(
        Schema.String,
        SchemaTransformation.transform({
            decode: (value) => value.trim(),
            encode: (value) => value.trim(),
        })
    )
);

const trimmedNonEmptyString = trimmedString.check(
    Schema.makeFilter((value: string) => value.trim().length > 0, {
        expected: "a non-blank string",
    })
);

const providerOptionChoiceSchema = Schema.Struct({
    id: trimmedNonEmptyString,
    label: trimmedNonEmptyString,
    description: Schema.optionalKey(trimmedString),
    isDefault: Schema.optionalKey(Schema.Boolean),
});

const selectProviderOptionDescriptorSchema = Schema.Struct({
    id: trimmedNonEmptyString,
    label: trimmedNonEmptyString,
    description: Schema.optionalKey(trimmedString),
    type: Schema.Literal("select"),
    options: Schema.Array(providerOptionChoiceSchema),
    currentValue: Schema.optionalKey(trimmedString),
    promptInjectedValues: Schema.optionalKey(Schema.Array(trimmedNonEmptyString)),
    role: Schema.optionalKey(Schema.Literal("reasoning")),
});

const booleanProviderOptionDescriptorSchema = Schema.Struct({
  id: trimmedNonEmptyString,
  label: trimmedNonEmptyString,
  description: Schema.optionalKey(trimmedString),
  type: Schema.Literal("boolean"),
  currentValue: Schema.optionalKey(Schema.Boolean),
});

const providerOptionDescriptorSchema = Schema.Union([
  selectProviderOptionDescriptorSchema,
  booleanProviderOptionDescriptorSchema,
]);

const modelCapabilitiesSchema = Schema.Struct({
    optionDescriptors: Schema.optionalKey(Schema.Array(providerOptionDescriptorSchema)),
});

const customModelEntrySchema = Schema.Struct({
    slug: trimmedNonEmptyString,
    name: Schema.optionalKey(trimmedNonEmptyString),
    capabilities: Schema.optionalKey(modelCapabilitiesSchema),
});

const customModelSettingSchema = Schema.Union([
    trimmedNonEmptyString, customModelEntrySchema
])

const codexSettingsInputSchema = Schema.Struct({
    setupMode: Schema.optionalKey(Schema.Literals(["managed", "existing"])),
    binaryPath: Schema.optionalKey(trimmedString),
    enabled: Schema.optionalKey(Schema.Boolean),
    homePath: Schema.optionalKey(trimmedString),
    shadowHomePath: Schema.optionalKey(trimmedString),
    launchArgs: Schema.optionalKey(trimmedString),
    customModels: Schema.optionalKey(Schema.Array(customModelSettingSchema)),
});

const decodeCodexSettingsInput = Schema.decodeUnknownSync(codexSettingsInputSchema);

export function defaultCodexSettings(): CodexSettings {
  return {
    enabled: true,
    binaryPath: "",
    homePath: "",
    shadowHomePath: "",
    launchArgs: "",
    customModels: [],
  };
}

export function parseCodexSettings(raw: unknown): CodexSettings {
    if (raw === undefined || raw === null) {
        return defaultCodexSettings();
    }
    const parsed = decodeCodexSettingsInput(raw);
    if (parsed.launchArgs) parseLaunchArgs(parsed.launchArgs);
    return {
        ...defaultCodexSettings(),
        ...parsed
    };
}

export function resolveRuntimePaths(
    settings: CodexSettings,
    env: Readonly<Record<string,string>>,
): NonNullable<ServerProvider["runtimePaths"]> {
    const homePath = 
        settings.homePath.length > 0
        ? expandHomePath(settings.homePath)
        : env.CODEX_HOME && env.CODEX_HOME.length > 0
        ? env.CODEX_HOME
            : process.env.CODEX_HOME && process.env.CODEX_HOME.length > 0
              ? process.env.CODEX_HOME : join(homedir(), ".codex");
    
    return {
        homePath, 
        shadowHomePath: settings.shadowHomePath.length > 0 ? settings.shadowHomePath : null,
    };
}
