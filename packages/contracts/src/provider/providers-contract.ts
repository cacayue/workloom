import { oc, type ContractProcedure, type Schema } from "@orpc/contract";
import type { z } from "zod";
import { providersListResponseSchema, type ProvidersListResponse } from "./provider-protocol.ts";

type ProvidersProcedure = ContractProcedure<
  Schema<unknown, unknown>,
  z.ZodType<ProvidersListResponse, ProvidersListResponse>,
  Record<never, never>,
  Record<never, never>
>;

export const providersContract: { readonly list: ProvidersProcedure; readonly refresh: ProvidersProcedure } = {
  list: oc.route({ method: "GET", path: "/api/providers" }).output(providersListResponseSchema),
  refresh: oc.route({ method: "POST", path: "/api/providers/refresh" }).output(providersListResponseSchema),
};
