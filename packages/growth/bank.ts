/** Family growth policy and deterministic command reducer. The caller supplies a
 * trusted clock, authorized actor and the existing unified wallet balance. */
import { z } from "zod";
export class BankError extends Error {
  readonly status: number;
  constructor(code: string, status: number) {
    super(code);
    this.status = status;
  }
}

const id = z.string().regex(/^[a-z][a-z0-9.-]{0,63}$/);
const name = z.string().trim().min(1).max(80);
const note = z.string().trim().min(1).max(160);
const amount = z.number().int().min(1).max(10000);
export const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => {
    const t = Date.parse(d + "T00:00:00Z");
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d;
  });
const count = z.number().int().min(0).max(8);
const dayType = z.enum(["school", "weekend", "holiday"]);
const habitSchema = z.strictObject({
  id,
  name,
  category: name,
  description: note,
  points: amount,
  school: count,
  weekend: count,
  holiday: count,
  active: z.boolean(),
});
const extraSchema = z.strictObject({
  id,
  name,
  points: amount,
  milestone: z.boolean(),
  active: z.boolean(),
});
const productSchema = z.strictObject({
  id,
  name,
  price: amount,
  weeklyLimit: z.number().int().min(1).max(100),
  active: z.boolean(),
});
export const policySchema = z
  .strictObject({
    habits: z.array(habitSchema).max(60),
    extras: z.array(extraSchema).max(40),
    products: z.array(productSchema).max(40),
    calendar: z
      .record(daySchema, dayType)
      .refine((x) => Object.keys(x).length <= 366),
    gameCalendar: z
      .record(daySchema, z.boolean())
      .refine((x) => Object.keys(x).length <= 366),
    gameDays: z.array(z.number().int().min(0).max(6)).max(7),
    price: amount,
    dailyMinutes: z.number().int().min(0).max(120),
    weeklyMinutes: z.number().int().min(0).max(600),
    baseMinutes: z.number().int().min(0).max(120),
    ordinaryLimit: z.number().int().min(0).max(100),
  })
  .superRefine((p, ctx) => {
    for (const list of [p.habits, p.extras, p.products])
      if (new Set(list.map((x) => x.id)).size !== list.length)
        ctx.addIssue({ code: "custom", message: "duplicate ID" });
    if (new Set(p.gameDays).size !== p.gameDays.length)
      ctx.addIssue({ code: "custom", message: "duplicate weekday" });
    if (p.extras.some((x) => x.milestone && (x.points < 3 || x.points > 10)))
      ctx.addIssue({ code: "custom", message: "milestone range" });
  });
export type Policy = z.infer<typeof policySchema>;
export const defaultPolicy = (): Policy => ({
  habits: [
    [
      "habit.threading",
      "穿针训练",
      "健康习惯",
      "按家庭安排完成一次有效训练",
      1,
      1,
      2,
    ],
    [
      "habit.eye-care",
      "眼睛遮盖训练",
      "健康习惯",
      "按当前实际安排完成；不适用时请家长确认",
      1,
      1,
      1,
    ],
    [
      "habit.bedtime",
      "按时上床",
      "生活",
      "22:00前完成洗漱、上床准备睡觉（家庭可调整）",
      1,
      1,
      1,
    ],
    [
      "habit.math",
      "认真完成数学作业/练习",
      "学习",
      "独立尝试、认真书写和订正，不要求全对",
      2,
      1,
      1,
    ],
    ["habit.chinese", "认真完成语文作业", "学习", "按要求认真完成", 1, 1, 1],
    ["habit.english", "认真完成英语作业", "学习", "认真完成，不敷衍", 1, 1, 1],
    [
      "habit.self-check",
      "主动检查作业",
      "自我管理",
      "主动检查，发现错误后改正",
      1,
      1,
      1,
    ],
    [
      "habit.self-start",
      "自觉开始并完成学习",
      "自我管理",
      "依约自行开始，不被反复催促",
      1,
      1,
      1,
    ],
    [
      "habit.read-zh",
      "主动中文阅读",
      "兴趣",
      "自由选择读物，无需测验",
      1,
      1,
      1,
    ],
    [
      "habit.read-en",
      "主动英语阅读",
      "兴趣",
      "自由选择读物，无需测验",
      1,
      1,
      1,
    ],
  ].map(([id, name, category, description, points, school, weekend]) => ({
    id: String(id),
    name: String(name),
    category: String(category),
    description: String(description),
    points: Number(points),
    school: Number(school),
    weekend: Number(weekend),
    holiday: Number(weekend),
    active: true,
  })),
  extras: [
    {
      id: "extra.help",
      name: "主动整理、家务或帮助家人",
      points: 1,
      milestone: false,
      active: true,
    },
    {
      id: "extra.correct",
      name: "独立发现并纠正错误",
      points: 1,
      milestone: false,
      active: true,
    },
    {
      id: "extra.try",
      name: "遇到困难尝试不同方法",
      points: 2,
      milestone: false,
      active: true,
    },
    {
      id: "extra.question",
      name: "提出问题、求证或分享发现",
      points: 2,
      milestone: false,
      active: true,
    },
    {
      id: "extra.art",
      name: "原创故事、绘画、手工",
      points: 3,
      milestone: false,
      active: true,
    },
    {
      id: "extra.ai",
      name: "成人协助下完成原创AI构思",
      points: 3,
      milestone: true,
      active: true,
    },
    {
      id: "extra.project",
      name: "自主设计并完成小项目",
      points: 5,
      milestone: true,
      active: true,
    },
  ],
  products: [
    {
      id: "shop.meal",
      name: "选择特别的周末餐点",
      price: 50,
      weeklyLimit: 1,
      active: true,
    },
    {
      id: "shop.movie",
      name: "选择家庭电影",
      price: 80,
      weeklyLimit: 1,
      active: true,
    },
    ...[10, 30, 50].map((n) => ({
      id: "shop.interest-" + n,
      name: n + "元额外兴趣购物额度",
      price: n * 10,
      weeklyLimit: 1,
      active: true,
    })),
  ],
  calendar: {},
  gameCalendar: {},
  gameDays: [5, 6, 0],
  price: 10,
  dailyMinutes: 5,
  weeklyMinutes: 15,
  baseMinutes: 10,
  ordinaryLimit: 3,
});
export type Version = { version: number; effective: string; policy: Policy };
export type TaskStatus =
  | "pending"
  | "confirmed"
  | "skip-pending"
  | "skipped"
  | "rejected"
  | "reversed";
export type Task = {
  key: string;
  day: string;
  habitId: string;
  slot: number;
  status: TaskStatus;
  autonomy: "independent" | "reminded" | "unknown";
  note: string;
  version: number;
  awardId?: string;
};
export type Extra = {
  id: string;
  day: string;
  typeId: string;
  description: string;
  status: "pending" | "approved" | "rejected" | "reversed";
  version: number;
  points: number;
  awardId?: string;
  milestone: boolean;
};
export type Redemption = {
  id: string;
  day: string;
  productId: string;
  label: string;
  quantity: number;
  cost: number;
  version: number;
  status: "pending" | "approved" | "fulfilled" | "rejected" | "refunded";
  transactionId?: string;
};
export type Bank = {
  start: string;
  versions: Version[];
  dayOverrides: Record<string, z.infer<typeof dayType>>;
  tasks: Record<string, Task>;
  extras: Record<string, Extra>;
  redemptions: Record<string, Redemption>;
  base: Record<string, number>;
  corrections: Record<string, string>;
};
export const startBank = (
  day: string,
  policy: Policy = defaultPolicy(),
): Bank => ({
  start: day,
  versions: [
    { version: 1, effective: day, policy: policySchema.parse(policy) },
  ],
  dayOverrides: {},
  tasks: {},
  extras: {},
  redemptions: {},
  base: {},
  corrections: {},
});
export const addDays = (d: string, n: number) =>
  new Date(Date.parse(d + "T00:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export const weekday = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();
export const weekStart = (d: string) => addDays(d, -((weekday(d) + 6) % 7));
export const versionAt = (b: Bank, d: string) =>
  b.versions.filter((v) => v.effective <= d).at(-1);
export const taskKey = (day: string, habitId: string, slot: number) =>
  day + "/" + habitId + "/" + slot;
export function dayTasks(b: Bank, day: string) {
  const v = versionAt(b, day);
  if (!v) return [];
  const kind =
    b.dayOverrides?.[day] ??
    v.policy.calendar[day] ??
    ([0, 6].includes(weekday(day)) ? "weekend" : "school");
  return v.policy.habits
    .filter((h) => h.active)
    .flatMap((h) =>
      Array.from({ length: h[kind] }, (_, i) => ({
        key: taskKey(day, h.id, i + 1),
        habit: h,
        slot: i + 1,
        task: b.tasks[taskKey(day, h.id, i + 1)],
        version: v.version,
      })),
    );
}
const charged = (r: Redemption) =>
  r.status === "approved" || r.status === "fulfilled";
export function gameAvailability(b: Bank, day: string, balance: number) {
  const p = versionAt(b, day)?.policy;
  if (!p)
    return {
      allowed: false,
      dayLeft: 0,
      weekLeft: 0,
      available: 0,
      base: 0,
      price: 10,
    };
  const game = Object.values(b.redemptions).filter(
    (r) => r.productId === "game" && charged(r),
  );
  const dayLeft = Math.max(
    0,
    p.dailyMinutes -
      game.filter((r) => r.day === day).reduce((a, r) => a + r.quantity, 0),
  );
  const weekLeft = Math.max(
    0,
    p.weeklyMinutes -
      game
        .filter((r) => weekStart(r.day) === weekStart(day))
        .reduce((a, r) => a + r.quantity, 0),
  );
  const allowed = p.gameCalendar?.[day] ?? p.gameDays.includes(weekday(day));
  return {
    allowed,
    dayLeft,
    weekLeft,
    available: allowed
      ? Math.min(dayLeft, weekLeft, Math.floor(balance / p.price))
      : 0,
    base: b.base[day] ?? 0,
    price: p.price,
  };
}
export function bankReport(b: Bank, from: string, to: string) {
  let applicable = 0,
    completed = 0,
    pending = 0,
    independent = 0,
    reminded = 0,
    planned = 0,
    earned = 0,
    spent = 0;
  for (let d = from < b.start ? b.start : from; d <= to; d = addDays(d, 1)) {
    for (const x of dayTasks(b, d)) {
      planned++;
      if (x.task?.status === "skipped") continue;
      applicable++;
      if (x.task?.status === "confirmed") {
        completed++;
        earned += x.habit.points;
        if (x.task.autonomy === "independent") independent++;
        if (x.task.autonomy === "reminded") reminded++;
      }
      if (x.task?.status === "pending" || x.task?.status === "skip-pending")
        pending++;
    }
  }
  for (const x of Object.values(b.extras))
    if (x.day >= from && x.day <= to && x.status === "approved")
      earned += x.points;
  for (const x of Object.values(b.redemptions))
    if (x.day >= from && x.day <= to && charged(x)) spent += x.cost;
  return {
    planned,
    applicable,
    completed,
    pending,
    independent,
    reminded,
    earned,
    spent,
    rate: applicable ? completed / applicable : null,
  };
}
const taskInput = {
  day: daySchema,
  habitId: id,
  slot: z.number().int().min(1).max(8),
};
export const bankCommandSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("bank-enable"), policy: policySchema }),
  z.strictObject({
    kind: z.literal("bank-policy"),
    effective: daySchema,
    policy: policySchema,
  }),
  z.strictObject({ kind: z.literal("bank-day-type"), day: daySchema, dayType }),
  z.strictObject({
    kind: z.literal("bank-claim"),
    ...taskInput,
    skip: z.boolean(),
    autonomy: z.enum(["independent", "reminded", "unknown"]),
    note: z.string().trim().max(160),
  }),
  z.strictObject({
    kind: z.literal("bank-confirm"),
    ...taskInput,
    decision: z.enum(["confirmed", "skipped", "rejected"]),
    autonomy: z.enum(["independent", "reminded", "unknown"]).optional(),
  }),
  z.strictObject({
    kind: z.literal("bank-extra"),
    day: daySchema,
    typeId: id,
    description: note,
  }),
  z.strictObject({
    kind: z.literal("bank-extra-review"),
    id: z.uuid(),
    approve: z.boolean(),
    points: z.number().int().min(3).max(10).optional(),
  }),
  z.strictObject({
    kind: z.literal("bank-redeem"),
    productId: id,
    quantity: z.number().int().min(1).max(120),
  }),
  z.strictObject({
    kind: z.literal("bank-redemption-review"),
    id: z.uuid(),
    decision: z.enum(["approved", "rejected", "fulfilled", "refunded"]),
    reason: z.string().trim().max(160),
  }),
  z.strictObject({
    kind: z.literal("bank-base"),
    minutes: z.number().int().min(0).max(120),
  }),
]);
export type BankCommand = z.infer<typeof bankCommandSchema>;
export const isParentBank = (c: BankCommand) =>
  !["bank-claim", "bank-extra", "bank-redeem"].includes(c.kind);
export type BankEffect = {
  kind: string;
  label: string;
  delta: number;
  day: string;
  policyVersion: number;
  reversalOf?: string;
  factKey?: string;
};
function check(c: unknown, code: string, status = 409): asserts c {
  if (!c) throw new BankError(code, status);
}
const normalized = (s: string) =>
  s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
export function applyBank(
  bank: Bank | undefined,
  c: BankCommand,
  ctx: {
    today: string;
    role: "parent" | "child";
    balance: number;
    requestId: string;
    legacySubjects?: string[];
  },
): { bank: Bank; effect: BankEffect } {
  check(!isParentBank(c) || ctx.role === "parent", "ROLE_FORBIDDEN", 403);
  const { today, requestId, balance } = ctx;
  if (c.kind === "bank-enable") {
    check(!bank, "BANK_ALREADY_ENABLED");
    return {
      bank: startBank(today, c.policy),
      effect: {
        kind: c.kind,
        label: "启用家庭成长银行",
        delta: 0,
        day: today,
        policyVersion: 1,
      },
    };
  }
  check(bank, "BANK_DISABLED", 403);
  const b = structuredClone(bank),
    current = versionAt(b, today)!;
  const effect: BankEffect = {
    kind: c.kind,
    label: "",
    delta: 0,
    day: today,
    policyVersion: current.version,
  };
  const dated = (d: string) => {
    check(d >= b.start && d <= today, "BANK_DATE", 422);
    const v = versionAt(b, d)!;
    effect.day = d;
    effect.policyVersion = v.version;
    return v;
  };
  switch (c.kind) {
    case "bank-policy": {
      check(
        c.effective > today && c.effective >= b.versions.at(-1)!.effective,
        "BANK_EFFECTIVE_DATE",
        422,
      );
      // Never remove stable IDs, only retire them; future snapshots may be superseded but are retained.
      const prev = b.versions.at(-1)!.policy;
      for (const k of ["habits", "extras", "products"] as const)
        check(
          prev[k].every((x) => c.policy[k].some((y) => y.id === x.id)),
          "BANK_RETIRE_NOT_DELETE",
          422,
        );
      check(
        [
          ...new Set([
            ...Object.keys(c.policy.calendar),
            ...Object.keys(prev.calendar),
          ]),
        ]
          .filter((d) => d <= today)
          .every((d) => c.policy.calendar[d] === prev.calendar[d]) &&
          [
            ...new Set([
              ...Object.keys(c.policy.gameCalendar),
              ...Object.keys(prev.gameCalendar ?? {}),
            ]),
          ]
            .filter((d) => d <= today)
            .every((d) => c.policy.gameCalendar[d] === prev.gameCalendar?.[d]),
        "BANK_PAST_CALENDAR",
        422,
      );
      b.versions.push({
        version: b.versions.at(-1)!.version + 1,
        effective: c.effective,
        policy: c.policy,
      });
      effect.label = "保存未来生效的规则";
      break;
    }
    case "bank-day-type": {
      dated(c.day);
      check(
        c.day === today && !Object.values(b.tasks).some((t) => t.day === c.day),
        "BANK_DAY_ALREADY_RECORDED",
      );
      b.dayOverrides[c.day] = c.dayType;
      effect.factKey = c.day;
      effect.label = "调整今日任务类型";
      break;
    }
    case "bank-claim":
    case "bank-confirm": {
      const v = dated(c.day);
      const item = dayTasks(b, c.day).find(
        (x) => x.habit.id === c.habitId && x.slot === c.slot,
      );
      check(item, "BANK_TASK_UNAVAILABLE");
      const old = b.tasks[item.key];
      check(
        !old || !["confirmed", "skipped", "reversed"].includes(old.status),
        "BANK_TASK_SETTLED",
      );
      if (c.kind === "bank-claim") {
        check(
          ctx.role === "child" || ctx.role === "parent",
          "ROLE_FORBIDDEN",
          403,
        );
        b.tasks[item.key] = {
          key: item.key,
          day: c.day,
          habitId: c.habitId,
          slot: c.slot,
          status: c.skip ? "skip-pending" : "pending",
          autonomy: c.autonomy,
          note: c.note,
          version: v.version,
        };
        effect.label =
          (c.skip ? "申请不适用 · " : "申报完成 · ") + item.habit.name;
      } else {
        check(ctx.role === "parent", "ROLE_FORBIDDEN", 403);
        if (c.decision === "confirmed") {
          const legacy = ctx.legacySubjects ?? [];
          check(
            !(
              legacy.length &&
              [
                "habit.self-check",
                "habit.self-start",
                ...legacy.map((x) => "habit." + x),
              ].includes(c.habitId)
            ),
            "BANK_LEGACY_OVERLAP",
          );
          effect.kind = "award";
          effect.delta = item.habit.points;
        }
        b.tasks[item.key] = {
          key: item.key,
          day: c.day,
          habitId: c.habitId,
          slot: c.slot,
          status: c.decision,
          autonomy: c.autonomy ?? old?.autonomy ?? "unknown",
          note: old?.note ?? "",
          version: v.version,
          ...(effect.delta ? { awardId: requestId } : {}),
        };
        effect.factKey = item.key;
        effect.label =
          (c.decision === "confirmed"
            ? "确认 · "
            : c.decision === "skipped"
              ? "不适用 · "
              : "暂未确认 · ") + item.habit.name;
      }
      break;
    }
    case "bank-extra": {
      const v = dated(c.day),
        type = v.policy.extras.find((x) => x.id === c.typeId && x.active);
      check(type, "BANK_EXTRA_UNAVAILABLE");
      check(
        !Object.values(b.extras).some(
          (x) =>
            x.status !== "rejected" &&
            normalized(x.description) === normalized(c.description) &&
            (x.day === c.day || x.milestone || type.milestone),
        ),
        "BANK_EXTRA_DUPLICATE",
      );
      if (c.typeId === "extra.correct")
        check(
          !b.tasks[taskKey(c.day, "habit.self-check", 1)] ||
            !["pending", "confirmed"].includes(
              b.tasks[taskKey(c.day, "habit.self-check", 1)].status,
            ),
          "BANK_SELF_CHECK_OVERLAP",
        );
      b.extras[requestId] = {
        id: requestId,
        day: c.day,
        typeId: type.id,
        description: c.description,
        status: "pending",
        version: v.version,
        points: type.points,
        milestone: type.milestone,
      };
      effect.label = "申请成长奖励 · " + type.name;
      break;
    }
    case "bank-extra-review": {
      const x = b.extras[c.id];
      check(x?.status === "pending", "BANK_EXTRA_UNAVAILABLE");
      const v = dated(x.day);
      if (c.approve) {
        if (c.points !== undefined) {
          check(
            x.milestone &&
              c.points >= (x.typeId === "extra.project" ? 5 : 3) &&
              c.points <= (x.typeId === "extra.ai" ? 5 : 10),
            "BANK_MILESTONE_RANGE",
            422,
          );
          x.points = c.points;
        }
        if (!x.milestone)
          check(
            Object.values(b.extras)
              .filter(
                (y) =>
                  y.day === x.day &&
                  !y.milestone &&
                  ["approved", "reversed"].includes(y.status),
              )
              .reduce((a, y) => a + y.points, 0) +
              x.points <=
              v.policy.ordinaryLimit,
            "BANK_EXTRA_LIMIT",
          );
        if (["extra.question", "extra.project", "extra.ai"].includes(x.typeId))
          check(
            !Object.values(b.extras).some(
              (y) =>
                y.day === x.day &&
                y.typeId.startsWith("digital.") &&
                ["approved", "reversed"].includes(y.status),
            ),
            "BANK_EXPLORATION_OVERLAP",
          );
        if (x.typeId === "extra.correct")
          check(
            b.tasks[taskKey(x.day, "habit.self-check", 1)]?.status !==
              "confirmed",
            "BANK_SELF_CHECK_OVERLAP",
          );
        x.status = "approved";
        x.awardId = requestId;
        effect.kind = "award";
        effect.delta = x.points;
        effect.factKey = x.id;
      } else x.status = "rejected";
      effect.label =
        (c.approve ? "确认成长奖励 · " : "暂不批准 · ") + x.description;
      break;
    }
    case "bank-redeem": {
      const p = current.policy,
        game = c.productId === "game",
        product = p.products.find((x) => x.id === c.productId && x.active);
      check(game || product, "BANK_PRODUCT_UNAVAILABLE");
      const cost = c.quantity * (game ? p.price : product!.price);
      check(balance >= cost, "GROWTH_BALANCE");
      if (game)
        check(
          c.quantity <= gameAvailability(b, today, balance).available,
          "BANK_GAME_LIMIT",
        );
      else check(c.quantity <= product!.weeklyLimit, "BANK_PRODUCT_LIMIT");
      b.redemptions[requestId] = {
        id: requestId,
        day: today,
        productId: c.productId,
        label: game ? "额外游戏时间" : product!.name,
        quantity: c.quantity,
        cost,
        version: current.version,
        status: "pending",
      };
      effect.label = "申请兑换 · " + b.redemptions[requestId].label;
      break;
    }
    case "bank-redemption-review": {
      const r = b.redemptions[c.id];
      check(r, "BANK_REDEMPTION_UNAVAILABLE");
      const p = current.policy;
      effect.factKey = r.id;
      if (c.decision === "approved") {
        check(
          r.status === "pending" && r.day === today,
          "BANK_REDEMPTION_EXPIRED",
        );
        check(balance >= r.cost, "GROWTH_BALANCE");
        if (r.productId === "game") {
          check(
            r.cost === r.quantity * p.price &&
              r.quantity <= gameAvailability(b, today, balance).available,
            "BANK_GAME_LIMIT",
          );
        } else {
          const product = p.products.find(
            (x) => x.id === r.productId && x.active,
          );
          check(
            product && r.cost === r.quantity * product.price,
            "BANK_PRODUCT_CHANGED",
          );
          const used = Object.values(b.redemptions)
            .filter(
              (x) =>
                x.productId === r.productId &&
                charged(x) &&
                weekStart(x.day) === weekStart(today),
            )
            .reduce((a, x) => a + x.quantity, 0);
          check(used + r.quantity <= product.weeklyLimit, "BANK_PRODUCT_LIMIT");
        }
        r.status = "approved";
        r.transactionId = requestId;
        effect.kind = "redeem";
        effect.delta = -r.cost;
      } else if (c.decision === "rejected") {
        check(r.status === "pending", "BANK_REDEMPTION_UNAVAILABLE");
        r.status = "rejected";
      } else if (c.decision === "fulfilled") {
        check(r.status === "approved", "BANK_REDEMPTION_UNAVAILABLE");
        r.status = "fulfilled";
      } else {
        check(r.status === "approved" && c.reason, "BANK_REFUND_UNAVAILABLE");
        r.status = "refunded";
        effect.kind = "refund";
        effect.delta = r.cost;
        effect.reversalOf = r.transactionId;
      }
      effect.label =
        {
          approved: "批准兑换",
          rejected: "拒绝兑换",
          fulfilled: "确认履约",
          refunded: "退兑",
        }[c.decision] +
        " · " +
        r.label +
        (c.reason ? " · " + c.reason : "");
      break;
    }
    case "bank-base": {
      check(
        (current.policy.gameCalendar?.[today] ??
          current.policy.gameDays.includes(weekday(today))) &&
          c.minutes <= current.policy.baseMinutes,
        "BANK_BASE_LIMIT",
      );
      b.base[today] = c.minutes;
      effect.label = "确认今日基础游戏时间 " + c.minutes + "分钟";
      break;
    }
  }
  // Symmetric exclusion: the same self-check cannot get both task and extra credit.
  if (
    c.kind === "bank-confirm" &&
    c.decision === "confirmed" &&
    c.habitId === "habit.self-check"
  )
    check(
      !Object.values(b.extras).some(
        (x) =>
          x.day === c.day &&
          x.typeId === "extra.correct" &&
          ["approved", "reversed"].includes(x.status),
      ),
      "BANK_SELF_CHECK_OVERLAP",
    );
  check(balance + effect.delta >= 0, "GROWTH_BALANCE");
  return { bank: b, effect };
}
export function reverseBankAward(
  b: Bank,
  id: string,
  reason: string,
  canReverse: boolean,
) {
  if (!canReverse) {
    b.corrections[id] = reason;
    return;
  }
  delete b.corrections[id];
  for (const t of Object.values(b.tasks))
    if (t.awardId === id) t.status = "reversed";
  for (const x of Object.values(b.extras))
    if (x.awardId === id) x.status = "reversed";
}
