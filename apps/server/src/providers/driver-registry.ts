import { isDeepStrictEqual } from "node:util";
import { editableCodexConfigSchema, type EditableProviderConfig, type ProviderDriverKind, type ServerSettings } from "@workloom/contracts";
import {
  ProviderDriverError,
  type EditableConfigParseResult,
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

  supportsEditableConfig(driverKind: ProviderDriverKind): boolean {
    return this.get(driverKind)?.parseEditableConfig !== undefined;
  }

  parseEditableConfig(driverKind: ProviderDriverKind, raw: unknown): EditableConfigParseResult<EditableProviderConfig> | undefined {
    const editable = this.get(driverKind)?.parseEditableConfig?.(raw);
    if (!editable?.success) return editable;
    const result = editableCodexConfigSchema.safeParse(editable.data);
    return result.success ? { success: true, data: result.data } : { success: false };
  }

  validateSettings(settings: ServerSettings, previous: ServerSettings) {
    for (const [id, instance] of Object.entries(settings.providerInstances)) {
      const driver = this.get(instance.driver);
      if (!driver) {
        if (isDeepStrictEqual(instance, previous.providerInstances[id])) continue;
        throw new Error("未注册的 Provider 驱动：" + instance.driver);
      }
      try { driver.parseConfig?.(instance.config); }
      catch { throw new Error("Provider 配置无效：" + id); }
      for (const entry of instance.environment ?? []) {
        if (entry.valueRedacted || typeof entry.value !== "string") throw new Error("Provider 环境变量缺少可解析的值：" + id + "." + entry.name);
      }
    }
    for (const [id, generator] of Object.entries(settings.textGenerators)) {
      if (typeof generator.apiKey !== "string" && !Object.hasOwn(settings.secretProviders, generator.apiKey.provider))
        throw new Error("文本生成器引用了不存在的秘密提供方：" + id);
    }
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