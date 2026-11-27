import type { ProviderDriverKind } from "@workloom/contracts";
import {
  ProviderDriverError,
  type ProviderDriver,
  type ProviderDriverCreateInput,
  type ProviderHost,
  type ProviderInstance,
} from "@workloom/provider-core";
import { Effect, type Scope } from "effect";

export class ProviderDriverRegistry {
  readonly #host: ProviderHost;
  readonly #drivers = new Map<ProviderDriverKind, ProviderDriver<unknown>>();

  constructor(host: ProviderHost) {
    this.#host = host;
  }

  register<Config>(driver: ProviderDriver<Config>): void {
    if (this.#drivers.has(driver.driverKind)) {
      throw new Error(`Provider driver '${driver.driverKind}' is already registered.`);
    }
    // The registry stores drivers with different config types, and create parses raw config when supported.
    this.#drivers.set(driver.driverKind, driver as unknown as ProviderDriver<unknown>);
  }

  get(driverKind: ProviderDriverKind): ProviderDriver<unknown> | undefined {
    return this.#drivers.get(driverKind);
  }

  create(
    driverKind: ProviderDriverKind,
    input: ProviderDriverCreateInput<unknown>,
  ): Effect.Effect<ProviderInstance, ProviderDriverError, Scope.Scope> {
    return Effect.suspend(() => {
      const driver = this.get(driverKind);
      if (driver === undefined) {
        return Effect.fail(new ProviderDriverError({
          driver: driverKind,
          instanceId: input.instanceId,
          detail: "Driver is not registered.",
        }));
      }
      const parseConfig = driver.parseConfig;
      if (parseConfig === undefined) {
        return driver.create(input, this.#host);
      }
      return Effect.try({
        try: () => parseConfig.call(driver, input.config),
        catch: (cause) =>
          new ProviderDriverError({
            driver: driverKind,
            instanceId: input.instanceId,
            detail: cause instanceof Error ? cause.message : String(cause),
            cause,
          }),
      }).pipe(
        Effect.flatMap((config) => driver.create({ ...input, config }, this.#host)),
      );
    });
  }
}