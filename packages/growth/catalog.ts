import type { Bank } from "./bank.ts";
export const pets = {
  dongdong: {
    name: "咚咚羊",
    price: 0,
    favorite: "icecream",
    line: "DongDong 是你的冬日暖羊咩！",
  },
  honey: {
    name: "蜜蜂 DongDong",
    price: 160,
    favorite: "honeytoast",
    line: "把每一点发现酿成甜甜的蜜。",
  },
  ducky: {
    name: "鸭鸭 DongDong",
    price: 280,
    favorite: "cookie",
    line: "准备好出发了吗？今天去哪里探险咩？",
  },
  bubble: {
    name: "泡泡",
    price: 0,
    favorite: "berry",
    line: "回来啦！今天发现了什么？",
  },
  sprout: {
    name: "芽芽",
    price: 12,
    favorite: "leaf",
    line: "一点点长大，也是一件了不起的事。",
  },
  nova: {
    name: "星星",
    price: 22,
    favorite: "cookie",
    line: "准备出发！下一个问题会把我们带去哪？",
  },
} as const;
export const treats = {
  berry: { name: "莓果", price: 2, growth: 2, icon: "🍓" },
  leaf: { name: "嫩叶卷", price: 3, growth: 3, icon: "🌿" },
  cookie: { name: "星星饼干", price: 4, growth: 4, icon: "🍪" },
  icecream: { name: "冰淇淋咩", price: 5, growth: 5, icon: "🍦" },
  honeytoast: { name: "蜂蜜吐司", price: 4, growth: 4, icon: "🍯" },
} as const;
export const decorations = {
  plant: { name: "窗边小盆栽", price: 6, icon: "🪴" },
  lantern: { name: "暖光小灯", price: 9, icon: "🏮" },
  flowers: { name: "雏菊花束", price: 10, icon: "🌼" },
  cushion: { name: "云朵地毯", price: 12, icon: "☁️" },
  pinwheel: { name: "转转风车", price: 12, icon: "✣" },
  scarf: { name: "探险围巾", price: 14, icon: "🧣" },
} as const;
export const scenes = {
  meadow: { name: "晴日花园", xp: 0 },
  sunset: { name: "晚霞小屋", xp: 60 },
  starlight: { name: "星夜小屋", xp: 150 },
} as const;
export type PetId = keyof typeof pets;
export type TreatId = keyof typeof treats;
export type DecorationId = keyof typeof decorations;
export type SceneId = keyof typeof scenes;
export type GrowthSource = "math" | "english" | "world" | "explore";
export const dailyLimit = 24;
export const rewardValues: Record<GrowthSource, number> = {
  math: 2,
  english: 2,
  world: 4,
  explore: 6,
};
export const sources: Record<GrowthSource, string> = {
  math: "数学书房",
  english: "英语天地",
  world: "认识世界",
  explore: "探索与创造",
};

export const stages = [
  { at: 0, label: "新朋友" },
  { at: 6, label: "熟悉啦" },
  { at: 15, label: "好伙伴" },
  { at: 30, label: "大朋友" },
];
export const stageFor = (xp: number) =>
  stages.findLastIndex(({ at }) => at <= xp);
export type GrowthState = {
  version: 1;
  revision: number;
  enabled: boolean;
  balance: number;
  active: PetId;
  friends: Partial<Record<PetId, { xp: number; meals: number }>>;
  pantry: Partial<Record<TreatId, number>>;
  furnishings: DecorationId[];
  // Older ledgers have a single equipped decoration. New commands keep an explicit set.
  decoration: DecorationId | null;
  placed?: DecorationId[];
  scene?: SceneId;
  bank?: Bank;
};
export function placedDecorations(state: GrowthState): DecorationId[] {
  return state.placed ?? (state.decoration ? [state.decoration] : []);
}
export function sceneUnlocked(state: GrowthState, scene: SceneId) {
  return (
    scenes[scene].xp === 0 ||
    Object.values(state.friends).some((friend) => friend.xp >= scenes[scene].xp)
  );
}
export function initialGrowth(): GrowthState {
  return {
    version: 1,
    revision: 0,
    enabled: false,
    balance: 0,
    active: "dongdong",
    friends: { dongdong: { xp: 0, meals: 0 } },
    pantry: {},
    furnishings: [],
    decoration: null,
  };
}
export type GrowthEntry = {
  id: string;
  kind: string;
  label: string;
  delta: number;
  at: string;
  source?: GrowthSource;
  reversalOf?: string;
  day?: string;
  policyVersion?: number;
  actor?: "parent" | "child" | "system";
  balanceAfter?: number;
  factKey?: string;
};
export type GrowthCandidate = {
  source: "world" | "explore";
  id: string;
  title: string;
  description: string[];
};
export type GrowthView = {
  state: GrowthState;
  entries: GrowthEntry[];
  earnedToday: number;
  candidates: GrowthCandidate[];
  businessDay?: string;
  bankAvailable?: boolean;
  bankCashflow?: Record<
    "week" | "month",
    { income: number; spent: number; refunds: number; corrections: number }
  >;
  bankEvidence?: { day: string; source: string; count: number }[];
};

export type GrowthLedgerPage = {
  entries: (GrowthEntry & { reversed: boolean })[];
  nextCursor: number | null;
};
