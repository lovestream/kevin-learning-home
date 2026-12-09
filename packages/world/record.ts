import * as z from "zod";
import { version } from "./schema.ts";

const position = z.number().int().min(0).max(7);
export const worldAction = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("activity-choice"), index: position }),
  z.strictObject({ kind: z.literal("transfer-choice"), index: position }),
  z.strictObject({
    kind: z.literal("perspective"),
    scene: position,
    role: position,
  }),
  z.strictObject({ kind: z.literal("clue-opened") }),
  z.strictObject({
    kind: z.literal("reflection"),
    text: z.string().trim().min(1).max(320),
  }),
]);
export type WorldAction = z.infer<typeof worldAction>;
export const worldCommand = z.strictObject({
  requestId: z.uuid(),
  attemptId: z.uuid(),
  expectedRevision: z.number().int().nonnegative(),
  lessonId: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  contentVersion: version,
  actions: z.array(worldAction).min(1).max(40),
});
export type WorldCommand = z.infer<typeof worldCommand>;
export type WorldObservation = Omit<
  WorldCommand,
  "expectedRevision" | "requestId"
> & {
  activityModule: "world";
  conceptId: string;
  engineVersion: string;
  lessonTitle: string;
  revision: number;
  at: string;
  firstChoice: number | null;
  firstTransferChoice: number | null;
  descriptions: string[];
};
