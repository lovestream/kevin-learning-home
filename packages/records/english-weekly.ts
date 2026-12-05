import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError } from "../contracts/index.ts";
import type { EnglishCard } from "../english/contract.ts";
import { englishQuizClue } from "../english/training.ts";
import { localDay, type WordSchedule } from "../english/review.ts";
import {
  clueContainsAnswer,
  normalizeAnswer,
  quizClueFor,
  spellingAnswersFor,
} from "../english/source-grading.mjs";
import { object, sourceState } from "./review.ts";

type Question = {
  id: string;
  cardId: string;
  clue: string;
  options: { id: string; label: string }[];
  answerId: string;
  first?: { optionId: string; eventId: string; occurredAt: number };
};
type Plan = { index: number; questions: Question[] };
export type WeeklyPlans = Record<string, Plan>;
export type WeeklyView = {
  week: string;
  status: "empty" | "ready" | "question" | "feedback" | "done" | "archived";
  total: number;
  answered: number;
  correct: number;
  question?: Pick<Question, "id" | "clue" | "options">;
  feedback?: { selectedId: string; answerId: string };
};

export function monday(day: string) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

const digest = (seed: string) =>
  createHash("sha256").update(seed).digest("hex");
const order = <T>(items: Iterable<T>, seed: string, key: (x: T) => string) =>
  [...items]
    .map((item) => ({ item, rank: digest(JSON.stringify([seed, key(item)])) }))
    .sort((a, b) => a.rank.localeCompare(b.rank))
    .map(({ item }) => item);

function forms(card: EnglishCard) {
  return spellingAnswersFor(card).map(normalizeAnswer);
}

function cue(card: EnglishCard) {
  return (
    [quizClueFor(card), card.zh, card.en, englishQuizClue(card)]
      .find(
        (text) =>
          text?.trim() &&
          !clueContainsAnswer(text, { ...card, acceptedAnswers: forms(card) }),
      )
      ?.trim() ?? ""
  );
}

function meanings(card: EnglishCard) {
  return [card.zh, card.en, card.quizClue].flatMap((text) =>
    text
      .split(/[;；、，/]/)
      .map((x) =>
        normalizeAnswer(x)
          .replace(/[.。!！?？]/g, "")
          .trim(),
      )
      .filter(Boolean),
  );
}

function overlaps(a: string[], b: string[]) {
  return a.some((x) => b.includes(x));
}

function makeQuestions(
  cards: Map<string, EnglishCard>,
  progress: Record<string, WordSchedule>,
  day: string,
  timeZone: string,
  week: string,
) {
  const eligible: EnglishCard[] = [];
  const used = new Set<string>();
  for (const [id, record] of Object.entries(progress)) {
    const card = cards.get(id);
    if (
      !card ||
      record.correct < 1 ||
      localDay(record.learnedAt, timeZone) >= day ||
      !cue(card)
    )
      continue;
    eligible.push(card);
  }
  const pool = order(cards.values(), week + ":options", (card) => card.id);
  const questions = [];
  for (const card of order(eligible, week + ":cards", (card) => card.id)) {
    const spellings = forms(card);
    if (spellings.some((word) => used.has(word))) continue;
    const clue = cue(card),
      targetMeanings = meanings(card),
      alternatives = card.semanticAlternatives.map(normalizeAnswer);
    const options = [card];
    const offset =
      Number.parseInt(digest(week + ":" + card.id).slice(0, 8), 16) %
      pool.length;
    for (let i = 0; i < pool.length && options.length < 4; i++) {
      const other = pool[(offset + i) % pool.length];
      const otherForms = forms(other);
      if (
        options.some((option) => overlaps(forms(option), otherForms)) ||
        overlaps(alternatives, otherForms) ||
        overlaps(spellings, other.semanticAlternatives.map(normalizeAnswer)) ||
        overlaps(targetMeanings, meanings(other))
      )
        continue;
      options.push(other);
    }
    if (options.length < 2) continue;
    for (const word of spellings) used.add(word);
    const answerId = randomUUID();
    questions.push({
      id: randomUUID(),
      cardId: card.id,
      clue,
      options: order(options, week + ":" + card.id + ":order", (x) => x.id).map(
        (x) => ({ id: x === card ? answerId : randomUUID(), label: x.word }),
      ),
      answerId,
    });
    if (questions.length === 5) break;
  }
  return questions;
}

export function hasArchivedWeek(payload: string | null, week: string) {
  if (!payload) return false;
  const source = sourceState("english", payload);
  const unresolved = object(source?.unresolvedData);
  return [source?.recognitionPlans, unresolved?.recognitionPlans].some(
    (plans) => {
      const ids = object(object(plans)?.[week])?.cardIds;
      return Array.isArray(ids) && ids.length > 0;
    },
  );
}

export function weeklyView(
  week: string,
  plan: Plan | undefined,
  archived: boolean,
  eligible: boolean,
): WeeklyView {
  const questions = plan?.questions ?? [];
  const question = plan ? questions[plan.index] : undefined;
  const first = question?.first;
  return {
    week,
    status: plan
      ? question
        ? first
          ? "feedback"
          : "question"
        : "done"
      : archived
        ? "archived"
        : eligible
          ? "ready"
          : "empty",
    total: questions.length,
    answered: questions.filter((q) => q.first).length,
    correct: questions.filter((q) => q.first?.optionId === q.answerId).length,
    ...(question
      ? {
          question: {
            id: question.id,
            clue: question.clue,
            options: question.options,
          },
        }
      : {}),
    ...(first
      ? {
          feedback: {
            selectedId: first.optionId,
            answerId: question!.answerId,
          },
        }
      : {}),
  };
}

export function hasWeeklyCandidates(
  cards: Map<string, EnglishCard>,
  progress: Record<string, WordSchedule>,
  day: string,
  zone: string,
) {
  return Object.entries(progress).some(([id, row]) => {
    const card = cards.get(id);
    return (
      card &&
      row.correct > 0 &&
      localDay(row.learnedAt, zone) < day &&
      cue(card)
    );
  });
}

const submit = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("weekly-start"), week: z.string() }),
  z.strictObject({
    action: z.literal("weekly-answer"),
    week: z.string(),
    questionId: z.uuid(),
    optionId: z.uuid(),
  }),
  z.strictObject({
    action: z.literal("weekly-next"),
    week: z.string(),
    questionId: z.uuid(),
  }),
]);

export function runWeekly(
  input: unknown,
  plans: WeeklyPlans,
  cards: Map<string, EnglishCard>,
  progress: Record<string, WordSchedule>,
  env: {
    now: number;
    timeZone: string;
    payload: string | null;
    requestId: string;
  },
) {
  const c = submit.safeParse(input);
  if (!c.success) throw new AppError("ENGLISH_COMMAND_SCHEMA", 422);
  const day = localDay(env.now, env.timeZone),
    week = monday(day);
  if (c.data.week !== week) throw new AppError("ENGLISH_WEEK_CHANGED", 409);
  const plan = plans[week];
  if (c.data.action === "weekly-start") {
    if (!plan && hasArchivedWeek(env.payload, week))
      throw new AppError("ENGLISH_WEEK_ARCHIVED", 422);
    if (!plan) {
      const questions = makeQuestions(cards, progress, day, env.timeZone, week);
      if (!questions.length)
        throw new AppError("ENGLISH_WEEK_NO_QUESTIONS", 422);
      plans[week] = { index: 0, questions };
    }
    return { week, recognitionEventId: null };
  }
  const question = plan?.questions[plan.index];
  if (!question || question.id !== c.data.questionId)
    throw new AppError("ENGLISH_WEEK_QUESTION_CHANGED", 409);
  if (c.data.action === "weekly-next") {
    if (!question.first) throw new AppError("ENGLISH_WEEK_UNANSWERED", 422);
    plan.index++;
    return { week, recognitionEventId: null };
  }
  if (question.first) throw new AppError("ENGLISH_WEEK_FIRST_SAVED", 409);
  const { optionId } = c.data;
  if (!question.options.some((option) => option.id === optionId))
    throw new AppError("ENGLISH_WEEK_OPTION_UNKNOWN", 422);
  question.first = { optionId, eventId: env.requestId, occurredAt: env.now };
  return { week, recognitionEventId: env.requestId };
}
