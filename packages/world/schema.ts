import * as z from "zod";

const slug = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const prose = z
  .string()
  .trim()
  .min(1)
  .max(1800)
  .refine((s) => !/[<>\u0000]/.test(s), "Use plain text");
export const version = z.string().regex(/^\d+\.\d+\.\d+$/);
export const conceptId = z.string().regex(/^WC-\d{4,}$/);
const textList = z.array(prose).min(1).max(12);
const domain = z.strictObject({
  id: slug,
  title: prose,
  childTitle: prose,
  question: prose,
  icon: slug,
  order: z.number().int().positive(),
});
const seedConcept = z.strictObject({
  id: conceptId,
  version,
  title: prose,
  domainIds: z.array(slug).min(1),
  corePrinciple: prose,
  status: z.literal("draft"),
});
export const seedSchema = z.strictObject({
  format: z.literal("kevin-world-concept-seed"),
  seedVersion: version,
  status: z.literal("planning-draft"),
  note: prose,
  foundations: textList,
  domains: z.array(domain).min(1).max(100),
  concepts: z.array(seedConcept).min(1).max(1000),
});
const source = z.strictObject({
  title: prose,
  url: z.url({ protocol: /^https$/ }),
  scope: prose,
});
const concept = z.strictObject({
  id: conceptId,
  version,
  title: prose,
  domainIds: z.array(slug).min(1),
  principle: prose,
  boundary: prose,
  counterexample: prose,
  type: z.enum(["observation", "model", "reasoning-tool", "discussion"]),
  editorialStatus: z.enum(["draft", "trial-reviewed"]),
  checkedOn: z.iso.date(),
  sources: z.array(source).max(12),
});
const option = z.strictObject({ label: prose, feedback: prose });
const choices = z.array(option).min(2).max(6);
const roles = z
  .array(z.strictObject({ name: prose, view: prose }))
  .min(2)
  .max(5);
const amount = z.number().int().min(0).max(10000);
const interaction = z.discriminatedUnion("engine", [
  z.strictObject({
    engine: z.literal("scenario-choice"),
    prompt: prose,
    options: choices,
    followup: prose,
  }),
  z.strictObject({
    engine: z.literal("role-perspective"),
    prompt: prose,
    scenes: z
      .array(
        z.strictObject({
          title: prose,
          story: prose,
          quote: prose,
          roles,
          takeaway: prose,
        }),
      )
      .min(2)
      .max(6),
  }),
  z.strictObject({
    engine: z.literal("social-simulation"),
    prompt: prose,
    model: z.discriminatedUnion("mode", [
      z.strictObject({
        mode: z.literal("budget"),
        total: amount.min(1),
        items: z
          .array(
            z.strictObject({
              name: prose,
              cost: amount,
              preference: amount.min(1),
            }),
          )
          .min(2)
          .max(5),
      }),
      z.strictObject({
        mode: z.literal("rules"),
        outcomes: z
          .array(
            z.strictObject({
              name: prose,
              rule: z.discriminatedUnion("kind", [
                z.strictObject({
                  kind: z.literal("winner"),
                  winner: z.union([z.literal(0), z.literal(1)]),
                  prize: amount.min(1),
                }),
                z.strictObject({
                  kind: z.literal("qualify"),
                  qualified: z.tuple([z.boolean(), z.boolean()]),
                  prize: amount.min(1),
                }),
              ]),
              reason: prose,
            }),
          )
          .min(2)
          .max(5),
        people: z.tuple([prose, prose]),
      }),
    ]),
  }),
  z.strictObject({
    engine: z.literal("information-detective"),
    prompt: prose,
    options: choices,
    clue: prose,
    nextCheck: prose,
    observations: z
      .strictObject({
        headers: z.tuple([prose, prose]),
        rows: z
          .array(
            z.strictObject({ label: prose, values: z.tuple([amount, amount]) }),
          )
          .min(2)
          .max(8),
      })
      .optional(),
  }),
  z.strictObject({
    engine: z.literal("expression-negotiation"),
    prompt: prose,
    options: z
      .array(option.extend({ otherView: prose }))
      .min(2)
      .max(6),
  }),
  z.strictObject({
    engine: z.literal("real-life-practice"),
    prompt: prose,
    options: z
      .array(z.strictObject({ label: prose, change: prose, record: prose }))
      .min(2)
      .max(6),
    safety: prose,
  }),
]);
const art = z.enum([
  "ruler",
  "bridge",
  "budget",
  "teams",
  "time",
  "evidence",
  "trust",
  "paper",
  "notebook",
]);
const transfer = z.strictObject({
  story: prose,
  prompt: prose,
  options: choices,
});
const lesson = z.strictObject({
  id: slug,
  contentVersion: version,
  engineVersion: z.literal("1.0.0"),
  conceptId,
  status: z.enum(["trial", "draft", "withdrawn"]),
  ages: z.tuple([
    z.number().int().min(6).max(18),
    z.number().int().min(6).max(18),
  ]),
  title: prose,
  hook: prose,
  story: prose,
  art,
  interaction,
  transfer,
  reflection: prose.optional(),
  blocks: z
    .array(z.enum(["story", "activity", "idea", "transfer", "reflection"]))
    .min(2)
    .max(5),
  english: z
    .strictObject({
      bankId: slug,
      groupId: slug,
      wordId: slug,
      contentVersion: slug,
      label: prose,
    })
    .optional(),
  math: z
    .strictObject({
      lessonId: z.string().regex(/^G3-[A-Z0-9]+-[A-Z0-9]+$/),
      contentVersion: z.string().regex(/^\d{4}-\d{2}-\d{2}\.\d+$/),
      label: prose,
    })
    .optional(),
});
export const editionSchema = z.strictObject({
  format: z.literal("kevin-world-edition"),
  schemaVersion: z.literal(1),
  edition: version,
  license: z.literal("project-original"),
  domains: z
    .array(domain.extend({ aliases: z.array(slug).default([]) }))
    .max(100),
  concepts: z.array(concept).max(1000),
  lessons: z.array(lesson).max(1500),
  relations: z
    .array(
      z.strictObject({
        from: conceptId,
        to: conceptId,
        type: z.enum(["related", "prerequisite", "contrasts", "applies-to"]),
      }),
    )
    .max(8000),
  redirects: z
    .array(z.strictObject({ from: slug, to: slug.nullable() }))
    .max(1000),
});
export type Edition = z.infer<typeof editionSchema>;
export type Lesson = z.infer<typeof lesson>;
export type WorldDomain = z.infer<typeof domain>;
export type Interaction = z.infer<typeof interaction>;
