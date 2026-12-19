import { useCallback, useEffect, useRef, useState } from "react";
import {
  BankPanel,
  BankDemo,
  PolicyEditor,
  bankErrorMessage,
} from "../preview/growth/Bank.tsx";
import { defaultPolicy, type BankCommand } from "../../packages/growth/bank.ts";
import Garden, { type GardenAction } from "../preview/growth/Garden.tsx";
import {
  rewardValues,
  dailyLimit,
  type GrowthLedgerPage,
  sources,
  type GrowthView,
} from "../../packages/growth/catalog.ts";
import { PrivateAPIError, request, type FamilySession } from "./client.ts";

type Action =
  | BankCommand
  | GardenAction
  | { kind: "enable" }
  | { kind: "review"; source: "world" | "explore"; id: string }
  | { kind: "reverse"; id: string; reason: string };

function useGrowth(
  session: FamilySession | null,
  learner: string,
  onDenied: () => void,
) {
  const [view, setView] = useState<GrowthView>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const pending = useRef<{
    action: Action;
    requestId: string;
    expectedRevision: number;
  } | null>(null);
  const endpoint = "/learners/" + learner + "/growth";
  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!session || !learner) return;
      try {
        const data = await request<GrowthView>(endpoint, { session, signal });
        if (!signal?.aborted) setView(data);
      } catch (error) {
        if (signal?.aborted) return;
        if (
          error instanceof PrivateAPIError &&
          [401, 403].includes(error.status)
        )
          onDenied();
        else setMessage("积分与房间暂时读不到，请重试。");
      }
    },
    [endpoint, learner, session, onDenied],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function manage(action: Action) {
    if (lock.current || !view || !session || !learner) return false;
    const old = pending.current;
    if (old && JSON.stringify(old.action) !== JSON.stringify(action)) {
      setMessage("上一次操作的结果尚未确认，请先重试原操作。");
      return false;
    }
    const entry = old ?? {
      action,
      requestId: crypto.randomUUID(),
      expectedRevision: view.state.revision,
    };
    pending.current = entry;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const next = await request<GrowthView>(endpoint, {
        method: "POST",
        session,
        body: {
          ...action,
          requestId: entry.requestId,
          expectedRevision: entry.expectedRevision,
        },
      });
      pending.current = null;
      setView(next);
      setMessage(next.entries[0]?.label ?? "已保存。");
      await load();
      return true;
    } catch (error) {
      if (error instanceof PrivateAPIError) {
        if (error.status !== 408 && error.status < 500) pending.current = null;
        if (error.status === 401) onDenied();
        if (bankErrorMessage(error.message))
          setMessage(bankErrorMessage(error.message)!);
        else if (error.message === "GROWTH_DAILY_LIMIT")
          setMessage("今天已达到积分上限，可以改天再核对这项成果。");
        else if (error.message === "GROWTH_BALANCE")
          setMessage("当前积分不足。请核对积分余额。");
        else if (error.status === 409) {
          setMessage("记录已更新，请确认后再点一次。");
          await load();
        } else setMessage("这次操作暂未完成，请重试。");
      } else setMessage("连接中断，重新点同一个操作可以安全重试。");
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const retry = pending.current
    ? () => {
        const action = pending.current?.action;
        if (action) void manage(action);
      }
    : undefined;
  return {
    view,
    message,
    busy,
    manage,
    load,
    retry,
    ledgerPath: endpoint + "/ledger",
  };
}

const ledgerDate = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "Asia/Shanghai",
});

function PointsLedger({
  path,
  session,
  onDenied,
  chooseCorrection,
}: {
  path: string;
  session: FamilySession;
  onDenied: () => void;
  chooseCorrection?: (id: string, label: string) => void;
}) {
  const [pages, setPages] = useState<GrowthLedgerPage[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function load(cursor?: number) {
    if (controller.current) return;
    const next = new AbortController();
    controller.current = next;
    setLoading(true);
    setError("");
    try {
      const page = await request<GrowthLedgerPage>(
        path + (cursor === undefined ? "" : "/" + cursor),
        { session, signal: next.signal },
      );
      if (!next.signal.aborted)
        setPages((old) => (cursor === undefined ? [page] : [...old, page]));
    } catch (failure) {
      if (next.signal.aborted) return;
      if (
        failure instanceof PrivateAPIError &&
        [401, 403].includes(failure.status)
      )
        onDenied();
      else setError("积分明细暂时读不到。");
    } finally {
      controller.current = null;
      if (!next.signal.aborted) setLoading(false);
    }
  }

  const last = pages.at(-1);
  const entries = pages.flatMap((page) => page.entries);
  return (
    <details
      className="pet-points-ledger"
      onToggle={(event) => {
        if (event.currentTarget.open && !last) void load();
      }}
    >
      <summary>查看积分明细</summary>
      {entries.length > 0 ? (
        <ul>
          {entries.map((entry) => (
            <li key={entry.id}>
              <time dateTime={entry.at}>
                {ledgerDate.format(new Date(entry.at))}
              </time>
              <span>
                {entry.source ? sources[entry.source] + " · " : ""}
                {entry.label}
                {entry.reversed ? "（已更正）" : ""}
                {entry.day && entry.day !== entry.at.slice(0, 10)
                  ? " · 行为日 " + entry.day
                  : ""}
                {entry.balanceAfter !== undefined
                  ? " · 余额 " + entry.balanceAfter + "分"
                  : ""}
              </span>
              <strong>
                {entry.delta > 0 ? "+" : "−"}
                {Math.abs(entry.delta)} 分
              </strong>
              {chooseCorrection &&
                entry.kind === "award" &&
                !entry.reversed && (
                  <button
                    type="button"
                    onClick={() => chooseCorrection(entry.id, entry.label)}
                  >
                    选择更正
                  </button>
                )}
            </li>
          ))}
        </ul>
      ) : (
        last && <p>获得或使用积分后，明细会出现在这里。</p>
      )}
      {error && <p role="alert">{error}</p>}
      {loading && <p role="status">正在读取积分明细…</p>}
      {last?.nextCursor != null && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void load(last.nextCursor!)}
        >
          查看更早记录
        </button>
      )}
      {error && last?.nextCursor == null && (
        <button type="button" disabled={loading} onClick={() => void load()}>
          重新读取积分明细
        </button>
      )}
    </details>
  );
}

export function ChildGrowth({
  session,
  onDenied,
}: {
  session: FamilySession | null;
  onDenied: () => void;
}) {
  const g = useGrowth(session, session?.learners[0]?.id ?? "", onDenied);
  return (
    <>
      {g.view?.state.bank && g.view.businessDay && session ? (
        <BankPanel
          bank={g.view.state.bank}
          balance={g.view.state.balance}
          today={g.view.businessDay}
          role="child"
          manage={g.manage}
          busy={g.busy}
          earnedToday={g.view.earnedToday}
          cashflow={g.view.bankCashflow}
          ledger={
            <PointsLedger
              key={g.view.state.revision}
              path={g.ledgerPath}
              session={session}
              onDenied={onDenied}
            />
          }
        />
      ) : !session ? (
        <BankDemo />
      ) : (
        <section className="bank-feedback">
          <b>成长银行</b> · 请家长核对试行规则后开启。已有积分与伙伴不受影响。{" "}
          <a href="/parent">家长查看</a>
        </section>
      )}
      {g.message && (
        <p role="status" className="bank-feedback">
          {g.message}
        </p>
      )}
      <Garden
        bankDemo={!session}
        familyAvailable
        view={g.view}
        manage={g.manage}
        message={g.message}
        busy={g.busy}
        retry={g.retry}
        ledger={
          g.view?.state.enabled && session ? (
            <PointsLedger
              key={g.view.state.revision}
              path={g.ledgerPath}
              session={session}
              onDenied={onDenied}
            />
          ) : undefined
        }
      />
    </>
  );
}

export function ParentGrowth({
  session,
  learner,
  onDenied,
}: {
  session: FamilySession;
  learner: string;
  onDenied: () => void;
}) {
  const g = useGrowth(session, learner, onDenied);
  const [reason, setReason] = useState("");
  const [reversal, setReversal] = useState<{ id: string; label: string }>();
  const data = g.view;
  return (
    <section className="parent-project" aria-label="成长积分管理">
      <h2>成长积分与养成</h2>
      {data ? (
        data.state.enabled ? (
          <>
            <p>
              余额 {data.state.balance} 分，今日获得 {data.earnedToday}
              {data.state.bank ? "" : " / " + dailyLimit} 分。
            </p>
            <a href="/growth">打开成长银行与蛋仔家园</a>
            {data.state.bank && data.businessDay ? (
              <BankPanel
                bank={data.state.bank}
                today={data.businessDay}
                balance={data.state.balance}
                role="parent"
                busy={g.busy}
                manage={g.manage}
                earnedToday={data.earnedToday}
                cashflow={data.bankCashflow}
                evidence={data.bankEvidence}
              />
            ) : data.bankAvailable && data.businessDay ? (
              <details className="bank-panel">
                <summary>配置并开启家庭成长银行 V2</summary>
                <div className="bank-content">
                  <PolicyEditor
                    initial={defaultPolicy()}
                    today={data.businessDay}
                    busy={g.busy}
                    activate
                    save={(policy) => g.manage({ kind: "bank-enable", policy })}
                  />
                </div>
              </details>
            ) : (
              <p>家庭成长银行仍待正式启用授权；既有积分和学习服务保持原状。</p>
            )}

            <PointsLedger
              key={learner + "/" + data.state.revision}
              path={g.ledgerPath}
              session={session}
              onDenied={onDenied}
              chooseCorrection={(id, label) => {
                setReversal({ id, label });
                setReason("");
              }}
            />
            <h3>待核对的学习过程</h3>
            {data.candidates.length ? (
              data.candidates.map((candidate) => (
                <details key={candidate.source + "/" + candidate.id}>
                  <summary>
                    {sources[candidate.source]} · {candidate.title}
                  </summary>
                  <ul>
                    {candidate.description.map((text, index) => (
                      <li key={index}>{text}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    disabled={g.busy}
                    onClick={() =>
                      void g.manage({
                        kind: "review",
                        source: candidate.source,
                        id: candidate.id,
                      })
                    }
                  >
                    确认过程，记 {rewardValues[candidate.source]} 分
                    {data.state.bank ? "（独立里程碑，不重复奖励）" : ""}
                  </button>
                </details>
              ))
            ) : (
              <p>有新的课堂思考或独立探索记录时，会在这里供你核对。</p>
            )}
            {reversal && (
              <form
                className="pet-points-correction"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (
                    await g.manage({ kind: "reverse", id: reversal.id, reason })
                  ) {
                    setReversal(undefined);
                    setReason("");
                  }
                }}
              >
                <h3>更正积分</h3>
                <p>{reversal.label}</p>
                <label>
                  更正理由
                  <input
                    value={reason}
                    maxLength={160}
                    onChange={(event) => setReason(event.target.value)}
                    required
                  />
                </label>
                <button type="submit" disabled={g.busy || !reason.trim()}>
                  更正该笔积分
                </button>
                <button
                  type="button"
                  disabled={g.busy}
                  onClick={() => {
                    setReversal(undefined);
                    setReason("");
                  }}
                >
                  取消
                </button>
              </form>
            )}
          </>
        ) : (
          <>
            <p>
              为当前孩子开启统一积分。账户从 0
              分起算，咚咚羊会加入家园，之后的新学习证据按规则计分。
            </p>
            {data.bankAvailable && data.businessDay && (
              <details className="bank-panel">
                <summary>配置并开启家庭成长银行 V2</summary>
                <div className="bank-content">
                  <PolicyEditor
                    initial={defaultPolicy()}
                    today={data.businessDay}
                    busy={g.busy}
                    activate
                    save={(policy) => g.manage({ kind: "bank-enable", policy })}
                  />
                </div>
              </details>
            )}
            <button
              type="button"
              disabled={g.busy}
              onClick={() => void g.manage({ kind: "enable" })}
            >
              开启统一积分与养成
            </button>
          </>
        )
      ) : (
        <button type="button" onClick={() => void g.load()}>
          读取成长账户
        </button>
      )}
      {g.message && <p role="status">{g.message}</p>}
      {g.retry && (
        <button type="button" disabled={g.busy} onClick={g.retry}>
          重试上一次操作
        </button>
      )}
    </section>
  );
}
