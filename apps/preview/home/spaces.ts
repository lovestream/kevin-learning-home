export type LearningSpace = {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  href: string | null;
  available: boolean;
  pinned?: boolean;
};
// A space is an area of activity; courses/units stay within their own catalogs.
// Unavailable areas have no URL. Adding courses never adds a navigation item.
export const learningSpaces: LearningSpace[] = [
  {
    id: "math",
    title: "数学书房",
    description: "翻开课本，摆一摆、画一画，把关系想明白。",
    keywords: ["数学", "数学课", "课本", "math", "侦探", "思维"],
    href: "/subjects/math",
    available: true,
    pinned: true,
  },
  {
    id: "explore",
    title: "探索与创造",
    description: "留住一个为什么，试一试，让自己的想法慢慢长出来。",
    keywords: ["探索", "问题", "创造", "作品", "explore"],
    href: "/explore",
    available: true,
    pinned: true,
  },
  {
    id: "english",
    title: "英语天地",
    description: "翻开词卡，听一听，再合上书自己拼写。",
    keywords: ["英语", "单词", "english", "word"],
    href: "/subjects/english",
    available: true,
    pinned: true,
  },
  {
    id: "world",
    title: "认识世界",
    description: "从借东西、一起做事这些小事，看懂人和社会怎样运转。",
    keywords: [
      "世界知识",
      "社会",
      "交往",
      "利益",
      "合作",
      "感情",
      "规则",
      "借尺子",
    ],
    href: "/world",
    available: true,
    pinned: true,
  },
  {
    id: "growth",
    title: "蛋仔家园",
    description: "成长银行、每日任务、积分商城与伙伴小屋。",
    keywords: ["成长", "蛋仔", "积分", "成长银行", "家庭任务", "奖励商城"],
    href: "/growth",
    available: true,
  },
];
export const pinnedSpaces = (spaces = learningSpaces) =>
  spaces.filter((s) => s.available && s.href && s.pinned).slice(0, 4);
export function findSpaces(query: string, spaces = learningSpaces) {
  const q = query.trim().toLocaleLowerCase();
  return q
    ? spaces.filter((s) =>
        [s.title, ...s.keywords].some((v) => v.toLocaleLowerCase().includes(q)),
      )
    : [];
}
