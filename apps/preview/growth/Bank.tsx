import { useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock3,
  Coins,
  Gift,
  ListChecks,
  Settings,
  Sprout,
  TrendingUp,
} from "lucide-react";
import {
  addDays,
  applyBank,
  bankCommandSchema,
  bankReport,
  dayTasks,
  defaultPolicy,
  gameAvailability,
  startBank,
  versionAt,
  weekStart,
  policySchema,
  type Bank,
  type BankCommand,
  type Policy,
  type Redemption,
} from "../../../packages/growth/bank.ts";
import "./bank.css";
type Role = "child" | "parent";
const statuses: Record<string, string> = {
  pending: "待确认",
  confirmed: "已获得",
  "skip-pending": "待确认不适用",
  skipped: "不适用",
  rejected: "可补救",
  reversed: "已更正",
  approved: "已批准",
  fulfilled: "已履约",
  refunded: "已退兑",
};
const errors: Record<string, string> = {
  BANK_GAME_LIMIT: "今天或本周可兑换时间不足，或今天不是兑换日。",
  GROWTH_BALANCE: "积分余额不足。",
  BANK_EXTRA_LIMIT: "这天的普通成长奖励已达到上限。",
  BANK_SELF_CHECK_OVERLAP: "这次自查已在另一项记录中，不重复奖励。",
  BANK_EXPLORATION_OVERLAP:
    "请先核对同日已有的探索奖励，避免对同一成果重复发分。",
  BANK_EXTRA_DUPLICATE: "相同成果已经申报过。",
  BANK_TASK_SETTLED: "这项任务已经结算。",
  BANK_REDEMPTION_EXPIRED: "申请已过期，请拒绝后重新申请。",
  BANK_DAY_ALREADY_RECORDED:
    "已有任务记录，不能改写今日计划；请逐项标记不适用。",
  BANK_MILESTONE_RANGE: "请在该里程碑允许的分值范围内审批。",
  BANK_PRODUCT_LIMIT: "该奖励的每周配额不足。",
  BANK_LEGACY_OVERLAP: "旧学科规则已在这一天发过相关积分，不重复奖励。",
  BANK_ACTIVATION_REVIEW_REQUIRED: "正式启用尚未获得独立授权。",
  BANK_EFFECTIVE_DATE: "规则须从未来日期开始生效。",
  BANK_REFUND_UNAVAILABLE: "只能退回尚未履约的兑换，并填写理由。",
  BANK_RETIRE_NOT_DELETE: "已建立的项目不能删除，请停用。",
};
export const bankErrorMessage = (code: string) => errors[code];
const labelDate = (day: string) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("zh-CN", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    weekday: "long",
  });
type Props = {
  bank: Bank;
  balance: number;
  today: string;
  role: Role;
  busy?: boolean;
  manage: (c: BankCommand) => Promise<boolean>;
  earnedToday?: number;
  cashflow?: Record<
    "week" | "month",
    { income: number; spent: number; refunds: number; corrections: number }
  >;
  evidence?: { day: string; source: string; count: number }[];
  demo?: boolean;
  ledger?: React.ReactNode;
};
const minorId = () => crypto.randomUUID().slice(0, 8);
function Num({
  value,
  onChange,
  min = 0,
  max = 10000,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
export function PolicyEditor({
  initial,
  today,
  busy,
  activate = false,
  save,
}: {
  initial: Policy;
  today: string;
  busy?: boolean;
  activate?: boolean;
  save: (p: Policy, effective: string) => Promise<boolean>;
}) {
  const [p, setP] = useState(() => structuredClone(initial)),
    [effective, setEffective] = useState(addDays(today, 1)),
    [error, setError] = useState(""),
    [date, setDate] = useState(addDays(today, 1)),
    [dayType, setDayType] = useState<"school" | "weekend" | "holiday">(
      "holiday",
    );
  const updateHabit = (i: number, patch: Partial<Policy["habits"][number]>) =>
    setP((o) => ({
      ...o,
      habits: o.habits.map((h, j) => (i === j ? { ...h, ...patch } : h)),
    }));
  const updateExtra = (i: number, patch: Partial<Policy["extras"][number]>) =>
    setP((o) => ({
      ...o,
      extras: o.extras.map((h, j) => (i === j ? { ...h, ...patch } : h)),
    }));
  const updateProduct = (
    i: number,
    patch: Partial<Policy["products"][number]>,
  ) =>
    setP((o) => ({
      ...o,
      products: o.products.map((h, j) => (i === j ? { ...h, ...patch } : h)),
    }));
  return (
    <form
      className="bank-policy"
      onSubmit={async (e) => {
        e.preventDefault();
        const parsed = policySchema.safeParse(p);
        if (!parsed.success) {
          setError("规则未保存：请检查必填字段、整数范围和重复项目。");
          return;
        }
        setError("");
        await save(parsed.data, effective);
      }}
    >
      <p>
        {activate
          ? "请核对默认 10 分/分钟、每日5分钟和每周15分钟额外额度。这些是试行参数；开启后已有积分、伙伴和历史不变。"
          : "规则版本只前瞻生效；停用项目不会删除旧记录。默认按上海时间、周一至周日结算。"}
      </p>
      <details open>
        <summary>游戏与奖励上限</summary>
        <div className="bank-fields">
          <Num
            label="每分钟积分"
            min={1}
            value={p.price}
            onChange={(price) => setP({ ...p, price })}
          />
          <Num
            label="每日额外分钟"
            max={120}
            value={p.dailyMinutes}
            onChange={(dailyMinutes) => setP({ ...p, dailyMinutes })}
          />
          <Num
            label="每周额外分钟"
            max={600}
            value={p.weeklyMinutes}
            onChange={(weeklyMinutes) => setP({ ...p, weeklyMinutes })}
          />
          <Num
            label="每日基础分钟（独立资格）"
            max={120}
            value={p.baseMinutes}
            onChange={(baseMinutes) => setP({ ...p, baseMinutes })}
          />
          <Num
            label="普通额外奖励每日上限"
            max={100}
            value={p.ordinaryLimit}
            onChange={(ordinaryLimit) => setP({ ...p, ordinaryLimit })}
          />
        </div>
        <fieldset>
          <legend>允许兑换的星期</legend>
          <div className="bank-inline">
            {[1, 2, 3, 4, 5, 6, 0].map((d, i) => (
              <label key={d}>
                <input
                  type="checkbox"
                  checked={p.gameDays.includes(d)}
                  onChange={(e) =>
                    setP({
                      ...p,
                      gameDays: e.target.checked
                        ? [...p.gameDays, d]
                        : p.gameDays.filter((x) => x !== d),
                    })
                  }
                />
                周{"一二三四五六日"[i]}
              </label>
            ))}
          </div>
        </fieldset>
      </details>
      <details>
        <summary>
          每日任务 · {p.habits.filter((h) => h.active).length}项启用
        </summary>
        {p.habits.map((h, i) => (
          <div className="bank-edit-card" key={h.id}>
            <div className="bank-fields">
              <label>
                项目名称
                <input
                  value={h.name}
                  onChange={(e) => updateHabit(i, { name: e.target.value })}
                  required
                />
              </label>
              <label>
                分类
                <input
                  value={h.category}
                  onChange={(e) => updateHabit(i, { category: e.target.value })}
                  required
                />
              </label>
              <Num
                label="每次积分"
                min={1}
                value={h.points}
                onChange={(points) => updateHabit(i, { points })}
              />
              <Num
                label="上学日次数"
                max={8}
                value={h.school}
                onChange={(school) => updateHabit(i, { school })}
              />
              <Num
                label="周末次数"
                max={8}
                value={h.weekend}
                onChange={(weekend) => updateHabit(i, { weekend })}
              />
              <Num
                label="节假日次数"
                max={8}
                value={h.holiday}
                onChange={(holiday) => updateHabit(i, { holiday })}
              />
            </div>
            <label>
              完成标准
              <input
                value={h.description}
                onChange={(e) =>
                  updateHabit(i, { description: e.target.value })
                }
                required
              />
            </label>
            <div className="bank-inline">
              <label>
                <input
                  type="checkbox"
                  checked={h.active}
                  onChange={(e) => updateHabit(i, { active: e.target.checked })}
                />
                启用
              </label>
              <button
                type="button"
                disabled={i === 0}
                onClick={() =>
                  setP((o) => ({
                    ...o,
                    habits: o.habits.map((x, j) =>
                      j === i - 1 ? h : j === i ? o.habits[i - 1] : x,
                    ),
                  }))
                }
              >
                上移
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setP({
              ...p,
              habits: [
                ...p.habits,
                {
                  id: "habit.custom-" + minorId(),
                  name: "新项目",
                  category: "生活",
                  description: "按家庭约定完成",
                  points: 1,
                  school: 1,
                  weekend: 1,
                  holiday: 1,
                  active: true,
                },
              ],
            })
          }
        >
          新增任务
        </button>
      </details>
      <details>
        <summary>日历 · 节假日与调休</summary>
        <div className="bank-inline">
          <label>
            日期
            <input
              type="date"
              min={activate ? today : addDays(today, 1)}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            类型
            <select
              value={dayType}
              onChange={(e) => setDayType(e.target.value as typeof dayType)}
            >
              <option value="school">上学日</option>
              <option value="weekend">周末</option>
              <option value="holiday">节假日</option>
            </select>
          </label>
          <button
            type="button"
            disabled={!date || date < (activate ? today : addDays(today, 1))}
            onClick={() =>
              setP({ ...p, calendar: { ...p.calendar, [date]: dayType } })
            }
          >
            添加日期例外
          </button>
        </div>
        <div className="bank-inline">
          <span>游戏日期例外（独立于任务类型）</span>
          <button
            type="button"
            disabled={!date || date < (activate ? today : addDays(today, 1))}
            onClick={() =>
              setP({ ...p, gameCalendar: { ...p.gameCalendar, [date]: true } })
            }
          >
            该日允许兑换
          </button>
          <button
            type="button"
            disabled={!date || date < (activate ? today : addDays(today, 1))}
            onClick={() =>
              setP({ ...p, gameCalendar: { ...p.gameCalendar, [date]: false } })
            }
          >
            该日关闭兑换
          </button>
        </div>
        {Object.entries(p.gameCalendar ?? {})
          .sort()
          .map(([d, allowed]) => (
            <div className="bank-inline" key={"game-" + d}>
              <span>
                {d} · {allowed ? "允许游戏兑换" : "关闭游戏兑换"}
              </span>
              <button
                type="button"
                disabled={d <= today && !activate}
                onClick={() =>
                  setP({
                    ...p,
                    gameCalendar: Object.fromEntries(
                      Object.entries(p.gameCalendar).filter(([x]) => x !== d),
                    ),
                  })
                }
              >
                移除
              </button>
            </div>
          ))}
        {Object.entries(p.calendar)
          .sort()
          .map(([d, t]) => (
            <div className="bank-inline" key={d}>
              <span>
                {d} ·{" "}
                {{ school: "上学日", weekend: "周末", holiday: "节假日" }[t]}
              </span>
              <button
                type="button"
                disabled={d <= today && !activate}
                onClick={() =>
                  setP({
                    ...p,
                    calendar: Object.fromEntries(
                      Object.entries(p.calendar).filter(([x]) => x !== d),
                    ),
                  })
                }
              >
                移除
              </button>
            </div>
          ))}
      </details>
      <details>
        <summary>额外成长奖励</summary>
        {p.extras.map((x, i) => (
          <div className="bank-edit-card bank-fields" key={x.id}>
            <label>
              项目
              <input
                value={x.name}
                onChange={(e) => updateExtra(i, { name: e.target.value })}
              />
            </label>
            <Num
              label="分值"
              min={1}
              value={x.points}
              onChange={(points) => updateExtra(i, { points })}
            />
            <label>
              <input
                type="checkbox"
                checked={x.milestone}
                onChange={(e) =>
                  updateExtra(i, { milestone: e.target.checked })
                }
              />
              项目里程碑
            </label>
            <label>
              <input
                type="checkbox"
                checked={x.active}
                onChange={(e) => updateExtra(i, { active: e.target.checked })}
              />
              启用
            </label>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setP({
              ...p,
              extras: [
                ...p.extras,
                {
                  id: "extra.custom-" + minorId(),
                  name: "新奖励",
                  points: 1,
                  milestone: false,
                  active: true,
                },
              ],
            })
          }
        >
          新增奖励
        </button>
      </details>
      <details>
        <summary>商城商品</summary>
        {p.products.map((x, i) => (
          <div className="bank-edit-card bank-fields" key={x.id}>
            <label>
              名称
              <input
                value={x.name}
                onChange={(e) => updateProduct(i, { name: e.target.value })}
              />
            </label>
            <Num
              label="积分价格"
              min={1}
              value={x.price}
              onChange={(price) => updateProduct(i, { price })}
            />
            <Num
              label="每周配额"
              min={1}
              max={100}
              value={x.weeklyLimit}
              onChange={(weeklyLimit) => updateProduct(i, { weeklyLimit })}
            />
            <label>
              <input
                type="checkbox"
                checked={x.active}
                onChange={(e) => updateProduct(i, { active: e.target.checked })}
              />
              启用
            </label>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setP({
              ...p,
              products: [
                ...p.products,
                {
                  id: "shop.custom-" + minorId(),
                  name: "新商品",
                  price: 20,
                  weeklyLimit: 1,
                  active: true,
                },
              ],
            })
          }
        >
          新增商品
        </button>
      </details>
      {!activate && (
        <label>
          新规则生效日
          <input
            type="date"
            min={addDays(today, 1)}
            value={effective}
            onChange={(e) => setEffective(e.target.value)}
            required
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="bank-primary" type="submit" disabled={busy}>
        {activate ? "确认试行配置并开启成长银行" : "保存下一版规则"}
      </button>
    </form>
  );
}
export function BankPanel({
  bank,
  balance,
  today,
  role,
  busy,
  manage,
  earnedToday,
  cashflow,
  evidence,
  demo,
  ledger,
}: Props) {
  const [dayKind, setDayKind] = useState<"school" | "weekend" | "holiday">(
    "holiday",
  );
  const [milestonePoints, setMilestonePoints] = useState<
    Record<string, number>
  >({});
  const [tab, setTab] = useState("today"),
    [day, setDay] = useState(today),
    [autonomy, setAutonomy] = useState<"independent" | "reminded" | "unknown">(
      "unknown",
    ),
    [extra, setExtra] = useState(""),
    [description, setDescription] = useState(""),
    [minutes, setMinutes] = useState(1),
    [refund, setRefund] = useState(""),
    [refundReason, setRefundReason] = useState(""),
    [period, setPeriod] = useState("week");
  const parent = role === "parent",
    v = versionAt(bank, day) ?? bank.versions[0],
    policy = versionAt(bank, today)!.policy,
    tasks = dayTasks(bank, day),
    game = gameAvailability(bank, today, balance),
    summary = bankReport(bank, day, day),
    pending = Object.values(bank.tasks).filter(
      (x) => x.status === "pending" || x.status === "skip-pending",
    ),
    requests = Object.values(bank.redemptions).sort((a, b) =>
      b.day.localeCompare(a.day),
    ),
    extras = Object.values(bank.extras).sort((a, b) =>
      b.day.localeCompare(a.day),
    );
  const report = bankReport(
    bank,
    period === "week" ? weekStart(today) : today.slice(0, 7) + "-01",
    today,
  );
  const categories = [...new Set(tasks.map((x) => x.habit.category))];
  const handleTask = (x: (typeof tasks)[number], skip = false) =>
    manage({
      kind: "bank-claim",
      day,
      habitId: x.habit.id,
      slot: x.slot,
      skip,
      autonomy,
      note: "",
    });
  const confirm = (
    x: (typeof tasks)[number],
    decision: "confirmed" | "skipped" | "rejected",
  ) =>
    manage({
      kind: "bank-confirm",
      day,
      habitId: x.habit.id,
      slot: x.slot,
      decision,
      ...(x.task ? {} : { autonomy }),
    });
  const redemptionAction = (
    r: Redemption,
    decision: "approved" | "rejected" | "fulfilled" | "refunded",
    reason = "",
  ) => manage({ kind: "bank-redemption-review", id: r.id, decision, reason });
  const extraOptions = v.policy.extras.filter((x) => x.active);
  return (
    <section id="growth-bank" className="bank-panel" aria-label="成长银行">
      <header className="bank-hero">
        <div>
          <p className="bank-kicker">
            <Sprout size={19} /> 成长银行
          </p>
          <h1>每一点努力，都值得记录</h1>
          <p>
            {demo
              ? "合成体验 · 不计真实积分，刷新清空"
              : "认真尝试，主动检查，慢慢养成自己的好习惯。"}
          </p>
        </div>
        <div className="bank-balance">
          <Coins />
          <span>{demo ? "示例余额" : "统一积分余额"}</span>
          <strong>
            {balance}
            <small> 分</small>
          </strong>
        </div>
      </header>
      <div className="bank-overview">
        <article>
          <span>
            <TrendingUp size={17} /> 今日获得
          </span>
          <strong>
            {earnedToday ?? bankReport(bank, today, today).earned}
            <small>分</small>
          </strong>
        </article>
        <article>
          <span>
            <ListChecks size={17} /> 待家长确认
          </span>
          <strong>
            {pending.length +
              extras.filter((x) => x.status === "pending").length +
              requests.filter((x) => x.status === "pending").length}
            <small>项</small>
          </strong>
        </article>
        <article>
          <span>
            <Clock3 size={17} /> 今日可兑额外时间
          </span>
          <strong>
            {game.available}
            <small>分钟</small>
          </strong>
          <small>{game.allowed ? "需家长批准" : "今天不开放兑换"}</small>
        </article>
      </div>
      <nav className="bank-nav" aria-label="成长银行功能">
        {[
          ["today", "今日任务", CalendarDays],
          ["extra", "成长奖励", Sprout],
          ["shop", "奖励商城", Gift],
          ["report", "成长报告", TrendingUp],
          ...(parent ? [["policy", "规则设置", Settings]] : []),
        ].map(([id, title, Icon]) => {
          const I = Icon as typeof Gift;
          return (
            <button
              type="button"
              key={String(id)}
              aria-pressed={tab === id}
              onClick={() => setTab(String(id))}
            >
              <I size={18} />
              {String(title)}
            </button>
          );
        })}
      </nav>
      {tab === "today" && (
        <div className="bank-content">
          <div className="bank-section-head">
            <div>
              <h2>{labelDate(day)}</h2>
              <span>
                {summary.completed} / {summary.applicable} 项已确认 · 计划最高{" "}
                {tasks
                  .filter((x) => x.task?.status !== "skipped")
                  .reduce((n, x) => n + x.habit.points, 0)}{" "}
                分
              </span>
            </div>
            <label>
              查看日期
              <input
                type="date"
                min={bank.start}
                max={today}
                value={day}
                onChange={(e) => {
                  if (e.target.value >= bank.start && e.target.value <= today)
                    setDay(e.target.value);
                }}
              />
            </label>
          </div>
          {parent && day === today && (
            <div className="bank-inline">
              <label>
                今日计划类型
                <select
                  aria-label="今日计划类型"
                  value={dayKind}
                  onChange={(e) => setDayKind(e.target.value as typeof dayKind)}
                >
                  <option value="school">上学日</option>
                  <option value="weekend">周末</option>
                  <option value="holiday">节假日</option>
                </select>
              </label>
              <button
                disabled={
                  busy || Object.values(bank.tasks).some((x) => x.day === today)
                }
                onClick={() =>
                  void manage({
                    kind: "bank-day-type",
                    day: today,
                    dayType: dayKind,
                  })
                }
              >
                调整今日计划
              </button>
              <small>已有记录时请逐项标为不适用。</small>
            </div>
          )}
          <progress
            max={Math.max(1, summary.applicable)}
            value={summary.completed}
            aria-label="今日已确认任务"
          />
          {parent && pending.some((x) => x.day !== day) && (
            <div className="bank-inline">
              <span>其他日期还有待确认任务：</span>
              {[...new Set(pending.map((x) => x.day))]
                .filter((d) => d !== day)
                .map((d) => (
                  <button key={d} onClick={() => setDay(d)}>
                    {d}
                  </button>
                ))}
            </div>
          )}
          <label className="bank-autonomy">
            完成方式（可选）
            <select
              value={autonomy}
              onChange={(e) => setAutonomy(e.target.value as typeof autonomy)}
            >
              <option value="unknown">暂不记录</option>
              <option value="independent">主动完成</option>
              <option value="reminded">提醒后完成</option>
            </select>
          </label>
          {parent &&
            evidence
              ?.filter((x) => x.day === day)
              .map((x) => (
                <p key={x.source} className="bank-evidence">
                  {x.source === "math" ? "数学" : "英语"}有 {x.count}{" "}
                  项独立正确的学习证据，仅供家庭任务确认参考，不自动另发积分。
                </p>
              ))}
          {categories.map((category) => (
            <section className="bank-category" key={category}>
              <h3>{category}</h3>
              <div className="bank-task-grid">
                {tasks
                  .filter((x) => x.habit.category === category)
                  .map((x) => {
                    const status = x.task?.status,
                      settled =
                        status &&
                        ["confirmed", "skipped", "reversed"].includes(status);
                    return (
                      <article
                        key={x.key}
                        className={
                          "bank-task " +
                          (status === "confirmed" ? "bank-complete" : "")
                        }
                      >
                        <div className="bank-task-top">
                          {status === "confirmed" ? (
                            <CheckCircle2 size={22} />
                          ) : (
                            <Circle size={22} />
                          )}
                          <span className="bank-point">+{x.habit.points}</span>
                        </div>
                        <h4>
                          {x.habit.name}
                          {tasks.filter((t) => t.habit.id === x.habit.id)
                            .length > 1
                            ? " · 第" + x.slot + "次"
                            : ""}
                        </h4>
                        <p>{x.habit.description}</p>
                        <span className="bank-status">
                          {status ? statuses[status] : "还未完成"}
                          {parent && x.task?.autonomy === "independent"
                            ? " · 主动"
                            : parent && x.task?.autonomy === "reminded"
                              ? " · 提醒后"
                              : ""}
                        </span>
                        {!settled && (
                          <div className="bank-actions">
                            {parent ? (
                              <>
                                <button
                                  className="bank-primary"
                                  disabled={busy}
                                  onClick={() => void confirm(x, "confirmed")}
                                >
                                  确认完成
                                </button>
                                <button
                                  disabled={busy}
                                  onClick={() => void confirm(x, "skipped")}
                                >
                                  不适用
                                </button>
                                {status?.includes("pending") && (
                                  <button
                                    disabled={busy}
                                    onClick={() => void confirm(x, "rejected")}
                                  >
                                    暂不确认
                                  </button>
                                )}
                              </>
                            ) : (
                              <>
                                <button
                                  className="bank-primary"
                                  disabled={busy || status === "pending"}
                                  onClick={() => void handleTask(x)}
                                >
                                  {status === "rejected"
                                    ? "补救后申报"
                                    : "我完成了"}
                                </button>
                                <button
                                  disabled={busy || status === "skip-pending"}
                                  onClick={() => void handleTask(x, true)}
                                >
                                  不适用
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
              </div>
            </section>
          ))}
          {!tasks.length && <p>今天没有安排任务。正常休息即可。</p>}
          <p className="bank-muted">
            未完成暂不得分，不扣除历史积分。不适用由家长确认；健康训练只按实际家庭安排补做。
          </p>
        </div>
      )}
      {tab === "extra" && (
        <div className="bank-content">
          <h2>今天有什么新发现？</h2>
          <p>
            没有额外任务也没关系。请写下真实发生的事情，不按数量或屏幕时长计分。
          </p>
          <form
            className="bank-fields"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await manage({
                  kind: "bank-extra",
                  day,
                  typeId: extra || extraOptions[0]?.id,
                  description,
                })
              ) {
                setDescription("");
              }
            }}
          >
            <label>
              行为日期
              <input
                type="date"
                min={bank.start}
                max={today}
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
            <label>
              类型
              <select
                value={extra || extraOptions[0]?.id || ""}
                onChange={(e) => setExtra(e.target.value)}
              >
                {extraOptions.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.points}分{x.milestone ? "（里程碑）" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              我做了什么
              <textarea
                rows={2}
                maxLength={160}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </label>
            <button
              className="bank-primary"
              disabled={busy || !description.trim() || !extraOptions.length}
            >
              提交奖励申请
            </button>
          </form>
          <h3>奖励申请</h3>
          {extras.length ? (
            extras.map((x) => (
              <article className="bank-list-row" key={x.id}>
                <div>
                  <b>{x.description}</b>
                  <small>
                    {x.day} · {statuses[x.status]} ·{" "}
                    {x.milestone ? "里程碑" : "普通奖励"}
                  </small>
                </div>
                <strong>{x.points} 分</strong>
                {parent && x.status === "pending" && (
                  <div className="bank-actions">
                    {x.milestone && (
                      <Num
                        label="里程碑批准分值"
                        min={x.typeId === "extra.project" ? 5 : 3}
                        max={x.typeId === "extra.ai" ? 5 : 10}
                        value={milestonePoints[x.id] ?? x.points}
                        onChange={(points) =>
                          setMilestonePoints((o) => ({ ...o, [x.id]: points }))
                        }
                      />
                    )}
                    <button
                      className="bank-primary"
                      disabled={busy}
                      onClick={() =>
                        void manage({
                          kind: "bank-extra-review",
                          id: x.id,
                          approve: true,
                          ...(x.milestone
                            ? { points: milestonePoints[x.id] ?? x.points }
                            : {}),
                        })
                      }
                    >
                      批准
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void manage({
                          kind: "bank-extra-review",
                          id: x.id,
                          approve: false,
                        })
                      }
                    >
                      暂不批准
                    </button>
                  </div>
                )}
              </article>
            ))
          ) : (
            <p>还没有额外奖励申请。</p>
          )}
        </div>
      )}
      {tab === "shop" && (
        <div className="bank-content">
          <h2>给努力选一份小奖励</h2>
          <article className="bank-game-card">
            <div>
              <h3>额外游戏时间</h3>
              <b>{game.price} 分 / 分钟</b>
              <p>
                基础资格：今日已确认 {game.base} 分钟，独立于积分。今日额外剩{" "}
                {game.dayLeft} 分钟，本周剩 {game.weekLeft} 分钟。
              </p>
              {!game.allowed && <p>今天不是约定的游戏兑换日。</p>}
            </div>
            <div className="bank-actions">
              <Num
                label="额外分钟"
                value={minutes}
                min={1}
                max={Math.max(1, game.available)}
                onChange={setMinutes}
              />
              <button
                className="bank-primary"
                disabled={busy || minutes < 1 || minutes > game.available}
                onClick={() =>
                  void manage({
                    kind: "bank-redeem",
                    productId: "game",
                    quantity: minutes,
                  })
                }
              >
                申请兑换 {minutes * game.price} 分
              </button>
            </div>
            {parent && (
              <div className="bank-actions">
                <button
                  disabled={busy || !game.allowed}
                  onClick={() =>
                    void manage({
                      kind: "bank-base",
                      minutes: policy.baseMinutes,
                    })
                  }
                >
                  确认今日基础 {policy.baseMinutes} 分钟
                </button>
                <button
                  disabled={busy || !game.allowed}
                  onClick={() => void manage({ kind: "bank-base", minutes: 0 })}
                >
                  取消今日基础资格
                </button>
              </div>
            )}
          </article>
          <div className="bank-product-grid">
            {policy.products
              .filter((x) => x.active)
              .map((x) => (
                <article key={x.id}>
                  <Gift size={27} />
                  <h3>{x.name}</h3>
                  <strong>{x.price} 分</strong>
                  <button
                    disabled={busy || balance < x.price}
                    onClick={() =>
                      void manage({
                        kind: "bank-redeem",
                        productId: x.id,
                        quantity: 1,
                      })
                    }
                  >
                    申请兑换
                  </button>
                </article>
              ))}
          </div>
          <p className="bank-muted">
            正常饭食、休息、陪伴、运动和学习资源不需要积分。申请通过后扣分，由家长确认实际履约。
          </p>
          <h3>兑换记录</h3>
          {requests.length ? (
            requests.map((r) => (
              <article className="bank-list-row" key={r.id}>
                <div>
                  <b>
                    {r.label} ×{r.quantity}
                    {r.productId === "game" ? " 分钟" : ""}
                  </b>
                  <small>
                    {r.day} · {statuses[r.status]}
                  </small>
                </div>
                <strong>{r.cost} 分</strong>
                {parent && r.status === "pending" && (
                  <div className="bank-actions">
                    <button
                      className="bank-primary"
                      disabled={busy || r.day !== today}
                      onClick={() => void redemptionAction(r, "approved")}
                    >
                      批准并扣分
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void redemptionAction(r, "rejected")}
                    >
                      拒绝
                    </button>
                  </div>
                )}
                {parent && r.status === "approved" && (
                  <div className="bank-actions">
                    <button
                      disabled={busy}
                      onClick={() => void redemptionAction(r, "fulfilled")}
                    >
                      确认履约
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setRefund(r.id);
                        setRefundReason("");
                      }}
                    >
                      退兑
                    </button>
                  </div>
                )}
                {refund === r.id && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (await redemptionAction(r, "refunded", refundReason))
                        setRefund("");
                    }}
                  >
                    <label>
                      退兑原因
                      <input
                        required
                        value={refundReason}
                        maxLength={160}
                        onChange={(e) => setRefundReason(e.target.value)}
                      />
                    </label>
                    <button disabled={busy || !refundReason.trim()}>
                      确认退兑
                    </button>
                    <button type="button" onClick={() => setRefund("")}>
                      取消
                    </button>
                  </form>
                )}
              </article>
            ))
          ) : (
            <p>还没有兑换记录。</p>
          )}
        </div>
      )}
      {tab === "report" && (
        <div className="bank-content">
          <div className="bank-section-head">
            <h2>看看自己一点点进步</h2>
            <select
              aria-label="报告周期"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              <option value="week">本周</option>
              <option value="month">本月</option>
            </select>
          </div>
          <div className="bank-overview">
            <article>
              <span>已确认 / 适用任务</span>
              <strong>
                {report.completed}/{report.applicable}
              </strong>
              <small>
                {report.rate === null
                  ? "没有计划"
                  : Math.round(report.rate * 100) + "% 已确认"}
              </small>
            </article>
            <article>
              <span>主动 / 提醒后完成</span>
              <strong>
                {report.independent}/{report.reminded}
              </strong>
              <small>仅统计已记录方式</small>
            </article>
            <article>
              <span>
                {cashflow ? "统一积分收入 / 支出" : "家庭奖励 / 商城支出"}
              </span>
              <strong>
                {cashflow?.[period === "week" ? "week" : "month"].income ??
                  report.earned}
                /
                {cashflow?.[period === "week" ? "week" : "month"].spent ??
                  report.spent}
              </strong>
              <small>待确认任务 {report.pending} 项</small>
              {cashflow && (
                <small>
                  退款 {cashflow[period === "week" ? "week" : "month"].refunds}{" "}
                  分 · 更正{" "}
                  {cashflow[period === "week" ? "week" : "month"].corrections}{" "}
                  分
                </small>
              )}
            </article>
          </div>
          <p>
            不适用的任务不计入分母。积分不是评价好坏的标准；已经稳定的习惯可以降低分值或停用。
          </p>
          {ledger}
        </div>
      )}
      {tab === "policy" && parent && (
        <div className="bank-content">
          <h2>管理规则</h2>
          {Object.keys(bank.corrections).length > 0 && (
            <p role="alert">
              余额不足待更正 {Object.keys(bank.corrections).length}{" "}
              笔；请到统一账本重新核对和处理。
            </p>
          )}
          <p>
            当前生效版本 V{versionAt(bank, today)?.version} ·{" "}
            {versionAt(bank, today)?.effective}
          </p>
          <PolicyEditor
            key={bank.versions.at(-1)!.version}
            initial={bank.versions.at(-1)!.policy}
            today={today}
            busy={busy}
            save={(policy, effective) =>
              manage({ kind: "bank-policy", policy, effective })
            }
          />
          <details>
            <summary>规则版本历史</summary>
            <ul>
              {bank.versions.map((v) => (
                <li key={v.version}>
                  V{v.version} · {v.effective} · {v.policy.price}分/分钟
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </section>
  );
}
export function BankDemo() {
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Shanghai",
  });
  const [demo, setDemo] = useState(() => ({
      bank: startBank(today),
      balance: 64,
    })),
    [role, setRole] = useState<Role>("child"),
    [message, setMessage] = useState("");
  async function manage(action: BankCommand) {
    try {
      const result = applyBank(demo.bank, bankCommandSchema.parse(action), {
        today,
        role,
        balance: demo.balance,
        requestId: crypto.randomUUID(),
      });
      setDemo({
        bank: result.bank,
        balance: demo.balance + result.effect.delta,
      });
      setMessage(result.effect.label);
      return true;
    } catch (e) {
      setMessage(
        bankErrorMessage((e as Error).message) ?? "这一步暂时无法完成。",
      );
      return false;
    }
  }
  return (
    <div className="bank-demo">
      <div className="bank-demo-bar">
        <b>体验不计真实积分</b>
        <span>模拟角色：</span>
        <button
          aria-pressed={role === "child"}
          onClick={() => setRole("child")}
        >
          孩子
        </button>
        <button
          aria-pressed={role === "parent"}
          onClick={() => setRole("parent")}
        >
          家长
        </button>
        <button
          onClick={() => {
            setDemo({ bank: startBank(today), balance: 64 });
            setMessage("");
            setRole("child");
          }}
        >
          重置体验
        </button>
      </div>
      <BankPanel
        key={role}
        bank={demo.bank}
        balance={demo.balance}
        today={today}
        role={role}
        demo
        manage={manage}
      />
      {message && (
        <p role="status" className="bank-feedback">
          {message}
        </p>
      )}
    </div>
  );
}
