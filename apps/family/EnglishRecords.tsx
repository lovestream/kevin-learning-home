import { useEffect, useRef, useState } from "react";
import English, { EnglishQuiz } from "../preview/english/English.tsx";
import { EnglishPersistenceContext } from "../preview/english/persistence.tsx";
import type {
  EnglishGroup,
  QuizView,
} from "../../packages/english/contract.ts";
import type { EnglishRecordView } from "../../packages/records/english.ts";
import type { EnglishLibraryView } from "../../packages/records/english-library.ts";
import { request, PrivateAPIError, type FamilySession } from "./client.ts";
import EnglishWeekly from "./EnglishWeekly.tsx";
const group = (id: string): EnglishGroup => ({
  id,
  bankId: "",
  title: "继续上次拼写",
  book: null,
  unit: 0,
  half: null,
  wordIds: [],
  readingImages: [],
});
export default function EnglishRecords({
  session,
  onDenied,
}: {
  session: FamilySession;
  onDenied: () => void;
}) {
  const [state, setState] = useState<EnglishRecordView | null>(null),
    [error, setError] = useState(""),
    [points, setPoints] = useState(0),
    [quiz, setQuiz] = useState<QuizView | null>(null),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  const live = useRef(state),
    queue = useRef(Promise.resolve()),
    unresolved = useRef<any>(null),
    envelopes = useRef(new Map<string, any>()),
    mounted = useRef(true);
  live.current = state;
  const path = "/learners/" + session.learners[0].id + "/english";
  const receive = (s: EnglishRecordView) => {
    if (
      live.current &&
      (s.sourceRevision < live.current.sourceRevision ||
        (s.sourceRevision === live.current.sourceRevision &&
          s.day < live.current.day))
    )
      return;
    live.current = s;
    if (mounted.current) setState(s);
  };
  useEffect(() => {
    mounted.current = true;
    let active = true;
    request<EnglishRecordView>(path + "/state", { session })
      .then((s) => {
        if (active) {
          receive(s);
          setError("");
        }
      })
      .catch((e) => {
        if (active) {
          if (e instanceof PrivateAPIError && [401, 403].includes(e.status))
            onDenied();
          else
            setError(
              "家庭英语记录没有读出来，请重连。不会用空记录覆盖已有进度。",
            );
        }
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [path, reload]);
  useEffect(() => {
    let active = true,
      inFlight = false;
    const refreshDue = async () => {
      if (!live.current || document.visibilityState === "hidden" || inFlight)
        return;
      inFlight = true;
      try {
        const s = await request<EnglishRecordView>(path + "/state", {
          session,
        });
        if (active) receive(s);
      } catch (e) {
        if (
          active &&
          e instanceof PrivateAPIError &&
          [401, 403].includes(e.status)
        )
          onDenied();
      } finally {
        inFlight = false;
      }
    };
    const timer = setInterval(() => void refreshDue(), 30000);
    const wake = () => void refreshDue();
    addEventListener("focus", wake);
    addEventListener("klh:english-navigation", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      active = false;
      clearInterval(timer);
      removeEventListener("focus", wake);
      removeEventListener("klh:english-navigation", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [path]);
  async function send(c: any) {
    try {
      const r = await request<{
        result: any;
        state: EnglishRecordView;
        pointsEarned?: number;
      }>(
        path + (c.input.action === "library-pack" ? "/word-pack" : "/commands"),
        { method: "POST", session, body: c },
      );
      receive(r.state);
      setPoints(r.pointsEarned ?? 0);
      unresolved.current = null;
      return r.result;
    } catch (e) {
      if (e instanceof PrivateAPIError) {
        unresolved.current = null;
        if ([401, 403].includes(e.status)) onDenied();
        if (e.status === 409) {
          if (e.message === "STALE_REVISION")
            envelopes.current.delete(c.requestId);
          receive(
            await request<EnglishRecordView>(path + "/state", { session }),
          );
          if (String(c.input.action).startsWith("weekly-"))
            throw new PrivateAPIError("本周题目已更新，请查看当前进度。", 409);
          if (
            String(c.input.action).startsWith("library-") ||
            c.input.action === "custom-start"
          )
            throw Error("生词本在另一个页面更新了。请核对最新词卡后再保存。");
          throw Error(
            "另一个页面更新了进度。你的输入还在；请打开“继续上次练习”核对最新题目后再提交。",
          );
        }
        if (e.message === "ENGLISH_WEEK_NO_QUESTIONS")
          throw new PrivateAPIError(
            "暂时没有适合出选择题的词，可以先继续学词卡。",
            422,
          );
        if (String(c.input.action).startsWith("weekly-"))
          throw new PrivateAPIError(
            "这次词义回顾没有保存，请查看当前题目。",
            e.status,
          );
        if (
          String(c.input.action).startsWith("library-") ||
          c.input.action === "custom-start"
        ) {
          const friendly: Record<string, string> = {
            ENGLISH_PACK_INVALID: "词包格式有误，请核对文件。",
            ENGLISH_WORD_FIELDS_INVALID: "请检查单词、释义、例句和来源。",
            IMAGE_INVALID: "词包图片无法读取，请检查图片格式和尺寸。",
            IMAGE_TIMEOUT: "图片核对超时，请重试。",
            MEDIA_BUSY: "正在核对其他图片，请稍后重试。",
            ENGLISH_PACK_IMAGE_QUOTA: "生词本配图已达到存档上限，请减少配图。",
            ENGLISH_WORD_NOT_FOUND: "这个词已经归档或不可用，请重新选择。",
          };
          throw Error(
            friendly[e.message] ??
              (/^[A-Z_]+$/.test(e.message)
                ? "这次保存没有完成，请重试。"
                : e.message),
          );
        }
        throw Error("这次操作没有保存，请核对题目后重试。");
      }
      unresolved.current = c;
      throw Error(
        "连接中断，这次操作尚未确认保存。请保持页面打开并重试；同一次操作不会重复记账。",
      );
    }
  }
  function command(input: any): Promise<any> {
    const task = queue.current
      .catch(() => {})
      .then(async () => {
        if (!live.current) throw Error("记录尚未读出。");
        if (unresolved.current) {
          const c = unresolved.current,
            r = await send(c);
          if (
            c.requestId === input.requestId ||
            (!input.requestId &&
              JSON.stringify(c.input) === JSON.stringify(input))
          )
            return r;
        }
        const { requestId, ...body } = input,
          id = requestId ?? crypto.randomUUID();
        const c = envelopes.current.get(id) ?? {
          requestId: id,
          expectedRevision: live.current.sourceRevision,
          input: body,
        };
        if (JSON.stringify(c.input) !== JSON.stringify(body))
          throw Error("同一次操作不能换成另一个答案，请先核对保存状态。");
        envelopes.current.set(id, c);
        return send(c);
      });
    queue.current = task.then(
      () => {},
      () => {},
    );
    return task;
  }
  async function begin(bankId: string) {
    setBusy(true);
    setError("");
    try {
      setQuiz(await command({ action: "review-start", bankId }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!state)
    return (
      <section className="english-page">
        <h1>打开你的英语记录</h1>
        {error ? (
          <p role="alert">
            {error}
            <button onClick={() => setReload((x) => x + 1)}>重新连接</button>
          </p>
        ) : (
          <p role="status">正在读取本机存档…</p>
        )}
      </section>
    );
  const resume = state.active ? (
    <EnglishQuiz
      key={state.active.sessionId}
      initial={state.active}
      initialDraft={state.draft}
      group={group(state.groupId!)}
      refresh={() => {}}
      onBack={() => location.assign("/subjects/english?view=review")}
    />
  ) : (
    <section>
      <h1>还没有进行中的练习</h1>
      <a href="/subjects/english">打开英语书架</a>
    </section>
  );
  const review = quiz ? (
    <EnglishQuiz
      key={quiz.sessionId}
      initial={quiz}
      group={group(state.groupId!)}
      refresh={() => {}}
      onBack={() => setQuiz(null)}
    />
  ) : (
    <section className="english-due" data-english-due>
      <header className="english-heading">
        <div>
          <p className="english-review-day">{state.day} · 记忆慢慢长出来</p>
          <h1>今天，回想几个老朋友。</h1>
          <p>先合上词卡自己拼写；需要帮助时可以放心点提示。</p>
        </div>
        <span className="english-welcome" aria-hidden="true">
          🌱
        </span>
      </header>
      <div className="english-review-counts">
        <article>
          <strong>{state.due.length}</strong>
          <span>今天安排的到期词</span>
        </article>
        <article>
          <strong>{state.trackedWords}</strong>
          <span>已加入复习的词卡</span>
        </article>
        <article>
          <strong>{state.independentFull}</strong>
          <span>未点提示的完整拼写首答正确次数</span>
        </article>
      </div>
      {state.active && !state.active.done && (
        <a className="english-primary" href="/subjects/english?view=resume">
          继续上次练习
        </a>
      )}
      <div className="english-collection-actions">
        {[...new Set(state.due.map((x) => x.bankId))].map((bank) => (
          <button key={bank} disabled={busy} onClick={() => void begin(bank)}>
            回想 {bank === "core2000" ? "核心词卡" : bank.toUpperCase()}{" "}
            的到期词
          </button>
        ))}
      </div>
      {!state.due.length && (
        <p className="english-empty">
          这会儿没有到期词。可以选一组新词，也可以休息。
        </p>
      )}
      <p>
        本次到期复习约 {state.estimatedMinutes} 分钟；新词建议最多{" "}
        {state.newLimit} 个。
        {state.backlog > 0
          ? `另有 ${state.backlog} 个到期词留到下一次，不扣分。`
          : "休息不会扣分。"}
      </p>
      {state.nextDueAt && (
        <p>
          最早到期：
          {new Date(state.nextDueAt).toLocaleString("zh-CN", {
            timeZone: state.timeZone,
          })}
          （北京时间）
        </p>
      )}
      <EnglishWeekly view={state.weekly} command={command} />
      <details>
        <summary>这些记录说明什么？</summary>
        <p>
          共保存 {state.attemptCount} 次作答，其中 {state.assistedFull}{" "}
          次完整拼写首答使用过帮助。订正保留首答；补空、冲刺回练和同日反复拼写不算延迟掌握。复习阶段也不等于已长期掌握。
        </p>
        <p>
          另保留 {state.archivedSessions}{" "}
          段以前的练习过程。收藏、确认导入的词包和自建词保存在家庭档案。自建词目前可手动练习，机器人比赛为临时活动。
        </p>
      </details>
      {error && <p role="alert">{error}</p>}
    </section>
  );
  return (
    <EnglishPersistenceContext
      value={{
        command,
        favoriteIds: state.favoriteIds,
        libraryRevision: state.sourceRevision,
        loadLibrary: () =>
          request<EnglishLibraryView>(path + "/library", { session }),
        saveDraft: async (q, answer) => {
          await command({
            action: "draft",
            sessionId: q.sessionId,
            taskId: q.taskId,
            answer,
          });
        },
        resume,
        review,
        notice: (
          <p className="english-storage-notice">
            本机家庭存档 · 首答与提示分别保存{" "}
            <a href="/subjects/english?view=review">到期复习</a> ·{" "}
            <a href="/parent">家长查看</a> · <a href="/growth">成长家园</a>
            {points > 0 && <span role="status"> · 获得 {points} 成长积分</span>}
            {state.active && !state.active.done && (
              <>
                {" "}
                · <a href="/subjects/english?view=resume">继续上次练习</a>
              </>
            )}
          </p>
        ),
      }}
    >
      <English />
    </EnglishPersistenceContext>
  );
}
