import { useCallback, useEffect, useRef, useState } from "react";
import Garden, { type GardenAction } from "../preview/growth/Garden.tsx";
import {
  rewardValues,
  sources,
  type GrowthView,
} from "../../packages/growth/catalog.ts";
import { PrivateAPIError, request, type FamilySession } from "./client.ts";

type Action =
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
        if (error.message === "GROWTH_DAILY_LIMIT")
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
  return { view, message, busy, manage, load };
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
    <Garden
      familyAvailable
      view={g.view}
      manage={g.manage}
      message={g.message}
      busy={g.busy}
    />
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
  const [reversal, setReversal] = useState("");
  const data = g.view;
  return (
    <section className="parent-project" aria-label="成长积分管理">
      <h2>成长积分与养成</h2>
      {data ? (
        data.state.enabled ? (
          <>
            <p>
              余额 {data.state.balance} 分，今日获得 {data.earnedToday} 分。
            </p>
            <a href="/growth">打开蛋仔家园</a>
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
                  </button>
                </details>
              ))
            ) : (
              <p>有新的课堂思考或独立探索记录时，会在这里供你核对。</p>
            )}
            <details>
              <summary>积分更正</summary>
              <label>
                选择一笔发放
                <select
                  value={reversal}
                  onChange={(e) => setReversal(e.target.value)}
                >
                  <option value="">请选择</option>
                  {data.entries
                    .filter(
                      (entry) =>
                        entry.kind === "award" &&
                        !data.entries.some(
                          (row) => row.reversalOf === entry.id,
                        ),
                    )
                    .map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.label} · {entry.delta} 分
                      </option>
                    ))}
                </select>
              </label>
              <label>
                更正理由
                <input
                  value={reason}
                  maxLength={160}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button
                type="button"
                disabled={g.busy || !reversal || !reason.trim()}
                onClick={() =>
                  void g.manage({ kind: "reverse", id: reversal, reason })
                }
              >
                更正该笔积分
              </button>
            </details>
          </>
        ) : (
          <>
            <p>
              为当前孩子开启统一积分。账户从 0
              分起算，泡泡会加入家园，之后的新学习证据按规则计分。
            </p>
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
    </section>
  );
}
