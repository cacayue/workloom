declare const idKind: unique symbol;
// Untagged wire and database strings are accepted; already-classified IDs cannot be swapped.
export type DomainId<Kind extends string> = string & { readonly [idKind]?: Kind };
export type ProjectId = string;
export type IsoDateTime = string;
export type NonNegativeInt = number;

export type DeepReadonly<T> = T extends object
  ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;
