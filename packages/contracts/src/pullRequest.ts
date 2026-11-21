import * as Schema from "effect/Schema";


/** `fast-forward` refuses unless the head contains the base, where `rebase` rewrites the branch onto it. */
export const PullRequestMergeMethod = Schema.Literals([
  "merge",
  "squash",
  "rebase",
  "fast-forward",
]);
export type PullRequestMergeMethod = typeof PullRequestMergeMethod.Type;
