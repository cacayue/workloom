/** `fast-forward` refuses unless the head contains the base, where `rebase` rewrites the branch onto it. */
export type PullRequestMergeMethod = "merge" | "squash" | "rebase" | "fast-forward";
