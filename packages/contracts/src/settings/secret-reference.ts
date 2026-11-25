
export type SecretProviderId = string;
export type SettingsSecretValue = string | SecretReference;
/** Points at a secret held by a configured secret provider; the secret itself is never stored. */
export interface SecretReference {
  readonly provider: SecretProviderId;
  readonly reference: string;
}