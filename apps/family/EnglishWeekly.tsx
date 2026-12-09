import { useEffect, useRef, useState } from "react";
import type { WeeklyView } from "../../packages/records/english-weekly.ts";
import "./english-weekly.css";
import { PrivateAPIError } from "./client.ts";

type WeeklyCommand = {
  action: string;
  week: string;
  questionId?: string;
  optionId?: string;
};

export default function EnglishWeekly({
  view,
  command,
}: {
  view: WeeklyView;
  command: (input: WeeklyCommand & { requestId: string }) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<(WeeklyCommand & { requestId: string }) | null>(null);
  const focus = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);
  const { week, status, question, feedback, answered, total, correct } = view;

  useEffect(() => {
    pending.current = null;
    setError("");
    if (started.current) focus.current?.focus();
  }, [week, status, question?.id]);

  async function save(action: WeeklyCommand["action"], optionId?: string) {
    if (busy) return;
    const input = pending.current ?? {
      action,
      week,
      ...(question ? { questionId: question.id } : {}),
      ...(optionId ? { optionId } : {}),
      requestId: crypto.randomUUID(),
    };
    pending.current = input;
    setError("");
    setBusy(true);
    started.current = true;
    try {
      await command(input);
      pending.current = null;
    } catch (e) {
      if (e instanceof PrivateAPIError) pending.current = null;
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="english-weekly"
      aria-labelledby="english-weekly-heading"
    >
      <header>
        <h2 id="english-weekly-heading" ref={focus} tabIndex={-1}>
          每周词义回顾
        </h2>
        <p>读意思，选单词。每周最多 5 道旧词题，只记第一次选择。</p>
      </header>
      {status === "empty" && (
        <p>还没有可用的旧词。今天新学的词，明天再来回顾。</p>
      )}
      {status === "archived" && (
        <p>旧档已留有本周的抽检计划。下周会安排新题。</p>
      )}
      {status === "ready" && (
        <button
          className="english-primary"
          disabled={busy || !!error}
          onClick={() => void save("weekly-start")}
        >
          开始本周回顾
        </button>
      )}
      {status === "done" && (
        <p role="status">
          本周回顾完成，第一次选对 {correct} / {total} 题。下周可以再来。
        </p>
      )}
      {question && (
        <>
          <p className="weekly-prompt">
            <span>
              第 {feedback ? answered : answered + 1} / {total} 题
            </span>
            <strong>{question.clue}</strong>
          </p>
          <div
            className="weekly-options"
            role="group"
            aria-label="选择对应的英文单词"
          >
            {question.options.map((option) => (
              <button
                key={option.id}
                lang="en"
                disabled={busy || !!feedback || !!error}
                data-result={
                  option.id === feedback?.answerId
                    ? "correct"
                    : option.id === feedback?.selectedId
                      ? "wrong"
                      : undefined
                }
                onClick={() => void save("weekly-answer", option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </>
      )}
      {feedback && (
        <>
          <p role="status">
            {feedback.selectedId === feedback.answerId
              ? "第一次就选对了。"
              : `正确答案是 ${question?.options.find((option) => option.id === feedback.answerId)?.label}。第一次选择已保存。`}
          </p>
          <button
            className="english-primary"
            disabled={busy || !!error}
            onClick={() => void save("weekly-next")}
          >
            {answered === total ? "查看本周结果" : "下一道词义题"}
          </button>
        </>
      )}
      {error && (
        <div role="alert">
          <p>{error}</p>
          {pending.current ? (
            <button
              disabled={busy}
              onClick={() => {
                if (pending.current) void save(pending.current.action);
              }}
            >
              重试刚才的操作
            </button>
          ) : (
            <button onClick={() => setError("")}>返回当前进度</button>
          )}
        </div>
      )}
      {busy && <p role="status">正在保存…</p>}
    </section>
  );
}
