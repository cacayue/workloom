import * as Schema from "effect/Schema";
import { TrimmedString } from "./baseSchemas.ts";
import { SecretReference } from "./secretReference.ts";

export const SettingsSecretValue = Schema.Union([TrimmedString, SecretReference]).pipe(
  Schema.annotateKey({ settingsSecret: true, settingsSecretReference: true }),
);
export type SettingsSecretValue = typeof SettingsSecretValue.Type;
