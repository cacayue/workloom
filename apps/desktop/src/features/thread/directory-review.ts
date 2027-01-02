import type { Project } from "@workloom/contracts";
import { createContext } from "react";
import { create } from "zustand";

export const DirectoryReview = createContext<{
  pending: boolean;
  relocated: () => void;
  review: (project: Project, next: string) => void;
} | null>(null);

type RootReview = { owner: string; from: string; next: string; open: boolean };
export const useRootReviews = create<Record<string, RootReview | undefined>>(() => ({}));
