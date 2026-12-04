import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Coins,
  Heart,
  Home,
  Sparkles,
} from "lucide-react";
import {
  dailyLimit,
  decorations,
  initialGrowth,
  pets,
  rewardValues,
  sources,
  stages,
  stageFor,
  treats,
  type DecorationId,
  type GrowthView,
  type PetId,
  type TreatId,
} from "../../../packages/growth/catalog.ts";
import "./garden.css";

const images: Record<PetId, string> = {
  bubble: new URL("./art/bubble.webp", import.meta.url).href,
  sprout: new URL("./art/sprout.webp", import.meta.url).href,
  nova: new URL("./art/nova.webp", import.meta.url).href,
};
const choices = Object.keys(pets) as PetId[];
const foods = Object.keys(treats) as TreatId[];
const decorationsList = Object.keys(decorations) as DecorationId[];
export type GardenAction =
  | { kind: "select" | "adopt"; petId: PetId }
  | { kind: "buy"; treatId: TreatId }
  | { kind: "feed"; petId: PetId; treatId: TreatId }
  | { kind: "decorate"; decorationId: DecorationId };

export default function Garden({
  view,
  manage,
  busy = false,
  message,
  familyAvailable = false,
}: {
  view?: GrowthView;
  manage?: (action: GardenAction) => void;
  busy?: boolean;
  message?: string;
  familyAvailable?: boolean;
}) {
  const [previewPet, setPreviewPet] = useState<PetId>("bubble");
  const [hello, setHello] = useState(false);
  const state = view?.state ?? initialGrowth();
  const enabled = !!view?.state.enabled && !!manage;
  const active = enabled ? state.active : previewPet;
  const friend = state.friends[active] ?? { xp: 0, meals: 0 };
  const level = stageFor(friend.xp);
  const next = stages[level + 1];

  return (
    <div className="garden" data-growth-page>
      <header className="garden-head">
        <div>
          <h1>成长家园</h1>
          <p>学到的每一点，可以在这里换成送给伙伴的小礼物。</p>
        </div>
        {enabled ? (
          <div className="garden-wallet">
            <Coins aria-hidden="true" />
            <div>
              <span>可用积分</span>
              <strong data-growth-balance>{state.balance}</strong>
            </div>
          </div>
        ) : (
          <span className="garden-mode">免登录体验</span>
        )}
      </header>
      <div
        className="garden-cottage"
        data-friend={active}
        data-stage={enabled ? level : 0}
      >
        <div className="garden-window" aria-hidden="true">
          <i />
          <b />
        </div>
        <button
          type="button"
          className="garden-pet"
          onClick={() => setHello(!hello)}
          aria-label={"摸摸" + pets[active].name}
          aria-pressed={hello}
        >
          <img src={images[active]} width="512" height="512" alt="" />
        </button>
        {state.decoration && (
          <span
            className="garden-furnishing"
            role="img"
            aria-label={decorations[state.decoration].name}
          >
            {decorations[state.decoration].icon}
          </span>
        )}
        <div className="garden-portrait">
          <h2>{pets[active].name}</h2>
          <p role="status">
            {hello ? pets[active].line : "轻轻点一下，我来和你打招呼。"}
          </p>
          {enabled && (
            <div className="garden-progress">
              <strong>{stages[level].label}</strong>
              {next && (
                <progress
                  value={friend.xp}
                  max={next.at}
                  aria-label="成长进度"
                />
              )}
              <small>
                {next
                  ? "再积累 " +
                    (next.at - friend.xp) +
                    " 点成长值，就到「" +
                    next.label +
                    "」"
                  : "已经长成大朋友啦。"}{" "}
                · 一起吃过 {friend.meals} 份点心
              </small>
            </div>
          )}
        </div>
      </div>
      {message && (
        <p className="garden-feedback" role="status">
          {message}
        </p>
      )}
      {!enabled && (
        <div className="garden-activate">
          <p>
            可以切换伙伴、摸摸它们。开启家庭档案中的统一积分后，就能用积分领养伙伴、兑换点心和布置房间。
          </p>
          {familyAvailable && (
            <a href="/parent">
              家长查看 <ArrowRight size={16} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
      <section id="garden-friends" className="garden-section">
        <h2>
          <Heart aria-hidden="true" /> 我的伙伴
        </h2>
        <div className="garden-shelf">
          {choices.map((id) => (
            <article key={id} className={active === id ? "garden-chosen" : ""}>
              <img
                src={images[id]}
                width="110"
                height="110"
                alt=""
                loading="lazy"
              />
              <h3>{pets[id].name}</h3>
              {enabled ? (
                state.friends[id] ? (
                  <button
                    type="button"
                    disabled={busy || id === active}
                    onClick={() => {
                      setHello(false);
                      manage?.({ kind: "select", petId: id });
                    }}
                  >
                    {id === active ? "正在陪伴" : "请来陪我"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || state.balance < pets[id].price}
                    onClick={() => {
                      setHello(false);
                      manage?.({ kind: "adopt", petId: id });
                    }}
                  >
                    {pets[id].price} 积分领养
                  </button>
                )
              ) : (
                <button
                  type="button"
                  aria-pressed={active === id}
                  onClick={() => {
                    setHello(false);
                    setPreviewPet(id);
                  }}
                >
                  看看{pets[id].name}
                </button>
              )}
            </article>
          ))}
        </div>
      </section>
      {enabled && (
        <section className="garden-section">
          <h2>
            <Sparkles aria-hidden="true" /> 点心小铺和背包
          </h2>
          <div className="garden-shelf garden-goods">
            {foods.map((id) => (
              <article key={id}>
                <span aria-hidden="true" className="garden-item">
                  {treats[id].icon}
                </span>
                <h3>{treats[id].name}</h3>
                <small>
                  背包 {state.pantry[id] ?? 0} 份
                  {pets[active].favorite === id
                    ? " · " + pets[active].name + "最喜欢"
                    : ""}
                </small>
                <div className="garden-actions">
                  <button
                    type="button"
                    disabled={busy || state.balance < treats[id].price}
                    onClick={() => manage?.({ kind: "buy", treatId: id })}
                  >
                    {treats[id].price} 积分兑换
                  </button>
                  <button
                    type="button"
                    disabled={busy || !(state.pantry[id] ?? 0)}
                    onClick={() =>
                      manage?.({ kind: "feed", petId: active, treatId: id })
                    }
                  >
                    喂{pets[active].name}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      {enabled && (
        <section className="garden-section">
          <h2>
            <Home aria-hidden="true" /> 布置房间
          </h2>
          <div className="garden-shelf garden-goods">
            {decorationsList.map((id) => (
              <article key={id}>
                <span aria-hidden="true" className="garden-item">
                  {decorations[id].icon}
                </span>
                <h3>{decorations[id].name}</h3>
                <button
                  type="button"
                  disabled={
                    busy ||
                    state.decoration === id ||
                    (!state.furnishings.includes(id) &&
                      state.balance < decorations[id].price)
                  }
                  onClick={() =>
                    manage?.({ kind: "decorate", decorationId: id })
                  }
                >
                  {state.decoration === id
                    ? "已摆好"
                    : state.furnishings.includes(id)
                      ? "摆进房间"
                      : decorations[id].price + " 积分兑换并摆放"}
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
      <section id="garden-rules" className="garden-section garden-rules">
        <h2>
          <BookOpen aria-hidden="true" /> 积分从哪里来
        </h2>
        <ul>
          <li>
            <a href="/subjects/math">{sources.math}</a>
            　未用提示且首答正确，每题 {rewardValues.math} 分
          </li>
          <li>
            <a href="/subjects/english">{sources.english}</a>
            　独立拼写首答正确，每词 {rewardValues.english} 分
          </li>
          <li>
            <a href="/world">{sources.world}</a>
            　完成活动、迁移和复述，经家长核对后每课 {rewardValues.world} 分
          </li>
          <li>
            <a href="/explore">{sources.explore}</a>
            　自行提出的问题有首猜、观察和反思，经家长核对后每项{" "}
            {rewardValues.explore} 分
          </li>
        </ul>
        <p>每天最多 {dailyLimit} 分。同一份成果只计一次。伙伴会等你回来。</p>
      </section>
      {enabled && view.entries.length > 0 && (
        <section className="garden-section garden-log">
          <h2>最近记录</h2>
          <ul>
            {view.entries.map((entry) => (
              <li key={entry.id}>
                <span>
                  {entry.source ? sources[entry.source] + " · " : ""}
                  {entry.label}
                </span>
                <span>
                  {entry.delta === 0
                    ? ""
                    : (entry.delta > 0 ? "+" : "") + entry.delta + " 分"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
