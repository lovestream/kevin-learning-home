import { createContext, useContext, type ReactNode } from "react";
import type { QuizView } from "../../../packages/english/contract.ts";
export type EnglishPersistence = {
  command: (body: any) => Promise<any>;
  saveDraft: (quiz: QuizView, answer: string) => Promise<void>;
  review: ReactNode;
  resume: ReactNode;
  notice: ReactNode;
};
export const EnglishPersistenceContext =
  createContext<EnglishPersistence | null>(null);
export const useEnglishPersistence = () =>
  useContext(EnglishPersistenceContext);
