import { useEffect, useState } from "react";
import { worldLessonHistoryPath } from "../../packages/world/rules.ts";
import World from "../preview/world/World.tsx";
import { request, PrivateAPIError, type FamilySession } from "./client.ts";
import type {
  WorldCommand,
  WorldObservation,
} from "../../packages/world/record.ts";

const endpoint = (learner: string) => "/learners/" + learner + "/world/records";
function useObservations(
  session: FamilySession | null,
  learner: string,
  onDenied: () => void,
) {
  const [saved, setSaved] = useState<WorldObservation[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    setSaved([]);
    setMessage("");
    if (!session || !learner) return;
    const controller = new AbortController();
    void request<{ observations: WorldObservation[] }>(endpoint(learner), {
      session,
      signal: controller.signal,
    })
      .then(({ observations }) => {
        if (!controller.signal.aborted)
          setSaved((current) =>
            [
              ...current,
              ...observations.filter(
                (row) =>
                  !current.some(
                    (item) =>
                      item.attemptId === row.attemptId &&
                      item.revision === row.revision,
                  ),
              ),
            ].slice(0, 100),
          );
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (
          error instanceof PrivateAPIError &&
          [401, 403].includes(error.status)
        )
          onDenied();
        else setMessage("课堂记录暂时读不到，重新打开页面可以再试。");
      });
    return () => controller.abort();
  }, [learner, session, onDenied]);
  return { saved, setSaved, message };
}

export function WorldRecords({
  path,
  session,
  onDenied,
}: {
  path: string;
  session: FamilySession | null;
  onDenied: () => void;
}) {
  const learner = session?.learners[0]?.id ?? "";
  const { saved, setSaved, message } = useObservations(
    session,
    learner,
    onDenied,
  );
  async function save(command: WorldCommand) {
    if (!session || !learner) throw Error("WORLD_DEVICE_REQUIRED");
    try {
      const observation = await request<WorldObservation>(endpoint(learner), {
        method: "POST",
        session,
        body: command,
      });
      setSaved((current) =>
        [
          observation,
          ...current.filter(
            ({ attemptId, revision }) =>
              attemptId !== observation.attemptId ||
              revision !== observation.revision,
          ),
        ].slice(0, 100),
      );
      return observation;
    } catch (error) {
      if (error instanceof PrivateAPIError && [401, 403].includes(error.status))
        onDenied();
      throw error;
    }
  }
  return (
    <>
      {message && <p role="status">{message}</p>}
      <World
        key={session ? learner : "preview"}
        path={path}
        persistence={session && learner ? { saved, save } : undefined}
      />
    </>
  );
}

export function ParentWorldRecords({
  session,
  learner,
  onDenied,
}: {
  session: FamilySession;
  learner: string;
  onDenied: () => void;
}) {
  const { saved, message } = useObservations(session, learner, onDenied);
  return (
    <section aria-label="认识世界学习记录">
      <h2>认识世界课堂记录</h2>
      {message ? (
        <p role="status">{message}</p>
      ) : !saved.length ? (
        <p>这里会显示孩子保存的课堂想法。</p>
      ) : (
        <ul>
          {saved.map((row) => (
            <li key={row.attemptId + "/" + row.revision}>
              <details>
                <summary>
                  {row.lessonTitle} · {new Date(row.at).toLocaleString("zh-CN")}
                </summary>
                <p>
                  课程版本 {row.contentVersion}，本次学习保存第 {row.revision}{" "}
                  批。
                </p>
                <p>
                  <a
                    href={worldLessonHistoryPath(
                      row.lessonId,
                      row.contentVersion,
                    )}
                  >
                    回看这一版课堂
                  </a>
                </p>
                <ol>
                  {row.descriptions.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ol>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
