import { z } from "zod";
import { AppError, sha256 } from "../contracts/index.ts";
import type { EnglishContent } from "../english/content.ts";
import type { EnglishCard } from "../english/contract.ts";
import { MyWords, type MyWord } from "../english/my-words.ts";
import { inspectPack, packCard } from "../english/pack.ts";
import { normalizeWordPackImage } from "./media.ts";

export type LibraryState = {
  favorites: string[];
  words: MyWord[];
  images: Record<string, string>;
};
export type EnglishLibraryView = {
  favorites: ReturnType<EnglishContent["publicCard"]>[];
  words: MyWord[];
  attempts: Record<string, number>;
};
export const emptyLibrary = (): LibraryState => ({
  favorites: [],
  words: [],
  images: {},
});

const customId = z.string().regex(/^custom:(?:[a-f0-9-]{36}|[a-f0-9]{64})$/);
const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("library-favorite"),
    wordId: z.string().max(160),
    saved: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("library-save"),
    wordId: customId.optional(),
    draft: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    action: z.literal("library-archive"),
    wordId: customId,
    archived: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("library-training"),
    wordIds: z.array(customId).min(1).max(200),
    train: z.boolean(),
  }),
  z.strictObject({ action: z.literal("library-pack"), pack: z.unknown() }),
]);
const parse = (input: unknown) => {
  const value = command.safeParse(input);
  if (!value.success) throw new AppError("ENGLISH_COMMAND_SCHEMA", 422);
  return value.data;
};

type PreparedPack = {
  title: string;
  items: { card: EnglishCard; image: string; train: boolean }[];
};
export async function preparePack(input: unknown): Promise<PreparedPack> {
  const action = parse(input);
  if (action.action !== "library-pack")
    throw new AppError("ENGLISH_COMMAND_SCHEMA", 422);
  let pack: ReturnType<typeof inspectPack>;
  try {
    pack = inspectPack(action.pack);
  } catch (e) {
    throw new AppError(
      e instanceof z.ZodError ? "ENGLISH_PACK_INVALID" : (e as Error).message,
      422,
    );
  }
  const items: PreparedPack["items"] = [];
  for (const word of pack.words) {
    const image = await normalizeWordPackImage(word.image);
    items.push({
      card: packCard(word, sha256(image), "family-word-pack"),
      image: image.toString("base64"),
      train: word.train,
    });
  }
  return { title: pack.title, items };
}

export function runLibrary(
  input: unknown,
  library: LibraryState,
  content: EnglishContent["cards"],
  now: number,
  pack?: PreparedPack,
) {
  const action = parse(input);
  if (action.action === "library-favorite") {
    if (!content.has(action.wordId))
      throw new AppError("ENGLISH_WORD_NOT_FOUND", 404);
    const ids = new Set(library.favorites);
    if (action.saved) ids.add(action.wordId);
    else ids.delete(action.wordId);
    library.favorites = [...ids];
    return { saved: action.saved };
  }
  const words = new MyWords();
  for (const word of library.words) words.entries.set(word.card.id, word);
  try {
    if (action.action === "library-save")
      words.save(action.draft, action.wordId, now);
    if (action.action === "library-archive")
      words.archive(action.wordId, action.archived, now);
    if (action.action === "library-training") {
      if (
        action.wordIds.some(
          (id) => !words.entries.has(id) || words.entries.get(id)?.archived,
        )
      )
        throw Error("请重新选择未归档的单词。");
      words.setTraining(action.wordIds, action.train);
    }
    if (action.action === "library-pack") {
      if (!pack) throw new AppError("ENGLISH_PACK_ROUTE_REQUIRED", 422);
      let added = 0;
      const wordIds = new Set<string>();
      for (const item of pack.items) {
        const ids = words.addPack([item.card], pack.title, item.train, now);
        if (ids.length) {
          library.images[item.card.image!] = item.image;
          added++;
        }
        const existing = [...words.entries.values()].find(
          ({ card }) =>
            card.id === item.card.id ||
            (card.word.toLowerCase() === item.card.word.toLowerCase() &&
              card.en.toLowerCase() === item.card.en.toLowerCase()),
        );
        if (existing && !existing.archived) wordIds.add(existing.card.id);
      }
      if (
        Object.values(library.images).reduce(
          (size, encoded) => size + encoded.length,
          0,
        ) >
        8 * 1024 * 1024
      )
        throw new AppError("ENGLISH_PACK_IMAGE_QUOTA", 413);
      library.words = [...words.entries.values()];
      return { added, wordIds: [...wordIds] };
    }
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(
      e instanceof z.ZodError
        ? "ENGLISH_WORD_FIELDS_INVALID"
        : (e as Error).message,
      422,
    );
  }
  library.words = [...words.entries.values()];
  return { saved: true };
}

const start = z.strictObject({
  action: z.literal("custom-start"),
  wordIds: z.array(customId).min(1).max(30),
});
export function customCards(input: unknown, library: LibraryState | undefined) {
  const action = start.safeParse(input);
  if (
    !action.success ||
    new Set(action.data.wordIds).size !== action.data.wordIds.length
  )
    throw new AppError("ENGLISH_COMMAND_SCHEMA", 422);
  const entries = new Map(library?.words.map((word) => [word.card.id, word]));
  return action.data.wordIds.map((id) => {
    const entry = entries.get(id);
    if (!entry || entry.archived)
      throw new AppError("ENGLISH_WORD_NOT_FOUND", 404);
    // A user-supplied image may show the spelling. Use the text clue for quizzes.
    return { ...entry.card, image: null };
  });
}
