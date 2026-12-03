export type ProjectId = string;
export type IsoDateTime = string;
export type NonNegativeInt = number;

export type DeepReadonly<T> = T extends object
  ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;
