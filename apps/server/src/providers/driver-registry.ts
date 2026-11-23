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

  register(driver: ProviderDriver<unknown>): void {
    if (this.#drivers.has(driver.driverKind)) {
      throw new Error(`Provider driver '${driver.driverKind}' is already registered.`);
    }
    this.#drivers.set(driver.driverKind, driver);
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
      const config = driver.parseConfig ? driver.parseConfig(input.config) : input.config;
      return driver.create({ ...input, config }, this.#host);
    });
  }
}