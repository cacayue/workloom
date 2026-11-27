import * as Schema from "effect/Schema";

const ServerSettingsOperation = Schema.Literals([
  "normalize",
  "check-exists",
  "create-provider-instance",
  "read-file",
  "read-provider-history",
  "read-project-settings",
  "read-secret",
  "remove-secret",
  "remove-stale-secret",
  "write-secret",
  "write-secret-provider",
  "write-file",
  "prepare-directory",
  "write-managed-setting",
  "use-disallowed-provider",
]);
const disallowedProviderMessage = (organization: string | undefined, label: string) =>
  `${organization === undefined ? "Your organization" : `${organization}'s`} policy does not allow the ${label} provider.`;

export class ServerSettingsError extends Schema.TaggedError<ServerSettingsError>()(
  "ServerSettingsError",
  {
    settingsPath: Schema.String,
    operation: ServerSettingsOperation,
    providerInstanceId: Schema.optional(Schema.String),
    environmentVariable: Schema.optional(Schema.String),
    /** For `write-managed-setting`: the locked dot path and who manages it. */
    managedSetting: Schema.optional(Schema.String),
    managedBy: Schema.optional(Schema.String),
    /** For `use-disallowed-provider`: the provider's name as users know it. */
    providerLabel: Schema.optional(Schema.String),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    if (this.operation === "write-managed-setting") {
      return `${this.managedSetting ?? "This setting"} is managed by ${this.managedBy ?? "your organization"} and cannot be changed.`;
    }
    if (this.operation === "use-disallowed-provider") {
      return disallowedProviderMessage(
        this.managedBy,
        this.providerLabel ?? this.providerInstanceId ?? "this",
      );
    }
    const provider =
      this.providerInstanceId === undefined ? "" : ` for provider ${this.providerInstanceId}`;
    const variable =
      this.environmentVariable === undefined
        ? ""
        : ` and environment variable ${this.environmentVariable}`;
    return `Server settings ${this.operation} failed${provider}${variable} at ${this.settingsPath}.`;
  }
}
