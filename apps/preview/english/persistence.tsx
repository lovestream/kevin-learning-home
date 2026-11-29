import { createContext, useContext, type ReactNode } from "react";
import type { QuizView } from "../../../packages/english/contract.ts";
import type { EnglishLibraryView } from "../../../packages/records/english-library.ts";
export type EnglishPersistence = {
  command: (body: any) => Promise<any>;
  saveDraft: (quiz: QuizView, answer: string) => Promise<void>;
  favoriteIds: string[];
  libraryRevision: number;
  loadLibrary: () => Promise<EnglishLibraryView>;
  review: ReactNode;
  resume: ReactNode;
  notice: ReactNode;
};
export const EnglishPersistenceContext =
  createContext<EnglishPersistence | null>(null);
export const useEnglishPersistence = () =>
  useContext(EnglishPersistenceContext);
