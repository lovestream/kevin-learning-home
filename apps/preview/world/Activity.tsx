import { createContext, useContext, useState } from "react";
import {
  Eye,
  Feather,
  MessageCircle,
  NotebookPen,
  Quote,
  RotateCcw,
} from "lucide-react";
import {
  budgetResult,
  gameScores,
  respond,
} from "../../../packages/world/rules.ts";
import type { Interaction } from "../../../packages/world/schema.ts";

import type { WorldAction } from "../../../packages/world/record.ts";

export const WorldActivityLog = createContext<
  ((action: WorldAction) => void) | undefined
>(undefined);
type Option = { label: string; feedback: string };
export function Choice({
  prompt,
  options,
  after,
  transfer = false,
}: {
  prompt: string;
  options: Option[];
  after?: (index: number) => React.ReactNode;
  transfer?: boolean;
}) {
  const record = useContext(WorldActivityLog);
  const [choice, select] = useState<{
    first: number | null;
    latest: number | null;
  }>({ first: null, latest: null });
  return (
    <>
      <p className="world-question">{prompt}</p>
      <div className="world-choices">
        {options.map((option, index) => (
          <button
            type="button"
            key={index}
            aria-pressed={choice.latest === index}
            onClick={() => {
              select((current) => respond(current, index, options.length));
              record?.({
                kind: transfer ? "transfer-choice" : "activity-choice",
                index,
              });
            }}
          >
            <span className="world-choice-mark" aria-hidden="true" />
            <span>{option.label}</span>
          </button>
        ))}
      </div>
      <div
        role="status"
        className="world-answer"
        data-first={choice.first ?? undefined}
      >
        {choice.latest !== null && (
          <>
            <p>{options[choice.latest].feedback}</p>
            {choice.latest !== choice.first && choice.first !== null && (
              <small>你最先选的是「{options[choice.first].label}」</small>
            )}
          </>
        )}
      </div>
      {choice.latest !== null && after?.(choice.latest)}
    </>
  );
}

function Picker({
  items,
  value,
  onPick,
  label,
}: {
  items: string[];
  value: number | null;
  onPick: (n: number) => void;
  label: string;
}) {
  return (
    <div className="world-picker" role="group" aria-label={label}>
      {items.map((name, index) => (
        <button
          type="button"
          key={index}
          aria-pressed={index === value}
          onClick={() => onPick(index)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function Perspective({
  config,
}: {
  config: Extract<Interaction, { engine: "role-perspective" }>;
}) {
  const record = useContext(WorldActivityLog);
  const [sceneIndex, setScene] = useState(0);
  const [role, setRole] = useState<number | null>(null);
  const [viewed, setViewed] = useState<number[]>([]);
  const scene = config.scenes[sceneIndex];
  return (
    <>
      <p className="world-question">{config.prompt}</p>
      <Picker
        label="选择情境"
        items={config.scenes.map((entry) => entry.title)}
        value={sceneIndex}
        onPick={(index) => {
          if (index !== sceneIndex) {
            setScene(index);
            setRole(null);
            setViewed([]);
          }
        }}
      />
      <div className="world-perspective-lab">
        <div className="world-stage world-perspective" aria-live="polite">
          <p className="world-scene-title">
            <MessageCircle size={19} aria-hidden="true" />
            {scene.title}
          </p>
          <p>{scene.story}</p>
          <blockquote>
            <Quote size={22} strokeWidth={1.7} aria-hidden="true" />
            <span>{scene.quote}</span>
          </blockquote>
        </div>
        <div className="world-perspective-voices">
          <p className="world-voices-title">
            <Eye size={19} aria-hidden="true" />
            换个位置看
          </p>
          <Picker
            label="选择故事里的人"
            items={scene.roles.map((entry) => entry.name)}
            value={role}
            onPick={(index) => {
              setRole(index);
              record?.({ kind: "perspective", scene: sceneIndex, role: index });
              setViewed((indices) =>
                indices.includes(index) ? indices : [...indices, index],
              );
            }}
          />
          <div className="world-answer" role="status">
            {role === null ? (
              <p className="world-voice-hint">
                点一个人，听听这个场景里可能的想法。
              </p>
            ) : (
              <p>{scene.roles[role].view}</p>
            )}
            {viewed.length === scene.roles.length && (
              <p className="world-scene-conclusion">
                <strong>两边一起看</strong>
                {scene.takeaway}
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function Simulation({
  config,
}: {
  config: Extract<Interaction, { engine: "social-simulation" }>;
}) {
  const record = useContext(WorldActivityLog);
  const [choice, setChoice] = useState<number | null>(null);
  const model = config.model;
  const items = model.mode === "budget" ? model.items : model.outcomes;
  const budget =
    model.mode === "budget"
      ? budgetResult(model.total, model.items, choice)
      : null;
  const outcome =
    model.mode === "rules" && choice !== null ? model.outcomes[choice] : null;
  const score = outcome ? gameScores(outcome.rule) : null;
  return (
    <>
      <p className="world-question">{config.prompt}</p>
      <Picker
        items={items.map((item) => item.name)}
        label="试一种方案"
        value={choice}
        onPick={(index) => {
          setChoice(index);
          record?.({ kind: "activity-choice", index });
        }}
      />
      <div
        className={"world-stage world-simulation-" + model.mode}
        role="status"
      >
        {budget && model.mode === "budget" && choice === null ? (
          <p className="world-budget-ready">
            可用预算{" "}
            <strong>
              {model.total}
              <small> 元</small>
            </strong>
          </p>
        ) : budget && model.mode === "budget" ? (
          <>
            <div className="world-budget-bar" aria-hidden="true">
              <meter value={budget.spent} max={model.total} />
            </div>
            <dl className="world-numbers">
              <div>
                <dt>支出</dt>
                <dd>{budget.spent} 元</dd>
              </div>
              <div>
                <dt>存下</dt>
                <dd>{budget.saved} 元</dd>
              </div>
              <div>
                <dt>预算</dt>
                <dd>{model.total} 元</dd>
              </div>
            </dl>
            {budget.alternative !== null && (
              <p>
                小满最看重的备选是
                <strong>「{model.items[budget.alternative].name}」</strong>
                。这就是这次选择放弃的机会。
              </p>
            )}
          </>
        ) : outcome && score && model.mode === "rules" ? (
          <>
            <dl className="world-numbers">
              {model.people.map((person, index) => (
                <div key={person}>
                  <dt>{person}</dt>
                  <dd>{score.points[index]} 分</dd>
                </div>
              ))}
              <div>
                <dt>两队合计</dt>
                <dd>{score.total} 分</dd>
              </div>
            </dl>
            <p>{outcome.reason}</p>
          </>
        ) : (
          <p>选一条规则，就能看到两队的结算单。</p>
        )}
        {choice !== null && (
          <button
            type="button"
            className="world-subtle"
            onClick={() => setChoice(null)}
          >
            <RotateCcw size={15} aria-hidden="true" />
            重新试
          </button>
        )}
      </div>
    </>
  );
}

function Evidence({
  config,
}: {
  config: Extract<Interaction, { engine: "information-detective" }>;
}) {
  const record = useContext(WorldActivityLog);
  const [clue, showClue] = useState(false);
  const observation = config.observations;
  return (
    <>
      {observation && (
        <table className="world-observation">
          <caption>
            <NotebookPen size={18} aria-hidden="true" />
            店主的两天记录
          </caption>
          <thead>
            <tr>
              <th scope="col">日期</th>
              {observation.headers.map((header) => (
                <th scope="col" key={header}>
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {observation.rows.map(({ label, values }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {values.map((value, index) => (
                  <td key={index}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Choice
        prompt={config.prompt}
        options={config.options}
        after={() => (
          <div className="world-notebook">
            <button
              type="button"
              className="world-primary"
              aria-expanded={clue}
              onClick={() => {
                showClue(!clue);
                if (!clue) record?.({ kind: "clue-opened" });
              }}
            >
              {clue ? "收起新线索" : "翻开新线索"}
            </button>
            {clue && (
              <div role="status">
                <p>{config.clue}</p>
                <p>{config.nextCheck}</p>
              </div>
            )}
          </div>
        )}
      />
    </>
  );
}

function Practice({
  config,
}: {
  config: Extract<Interaction, { engine: "real-life-practice" }>;
}) {
  const record = useContext(WorldActivityLog);
  const [choice, select] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const task = choice === null ? null : config.options[choice];
  return (
    <>
      <p className="world-question">{config.prompt}</p>
      <Picker
        label="挑一个实验改法"
        items={config.options.map((item) => item.label)}
        value={choice}
        onPick={(index) => {
          select(index);
          record?.({ kind: "activity-choice", index });
        }}
      />
      <p>{config.safety}</p>
      {task && (
        <div className="world-stage world-practice-note">
          <p>
            <strong>留下其他条件</strong>　{task.change}
          </p>
          <p>
            <strong>观察时记下</strong>　{task.record}
          </p>
          <label>
            <span>
              <Feather aria-hidden="true" size={16} />
              先在这里记下你的预测，或做过之后写观察结果
            </span>
            <textarea
              rows={3}
              value={notes}
              maxLength={320}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
          <small>只在这页临时显示，离开或刷新后清空。</small>
        </div>
      )}
    </>
  );
}

export default function Activity({ config }: { config: Interaction }) {
  switch (config.engine) {
    case "role-perspective":
      return <Perspective config={config} />;
    case "social-simulation":
      return <Simulation config={config} />;
    case "information-detective":
      return <Evidence config={config} />;
    case "real-life-practice":
      return <Practice config={config} />;
    case "scenario-choice":
      return (
        <Choice
          prompt={config.prompt}
          options={config.options}
          after={() => <p className="world-notebook">{config.followup}</p>}
        />
      );
    case "expression-negotiation":
      return (
        <Choice
          prompt={config.prompt}
          options={config.options}
          after={(index) => (
            <p className="world-notebook">{config.options[index].otherView}</p>
          )}
        />
      );
  }
}
