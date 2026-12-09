import { lazy, Suspense, useState } from "react";
import type { Edition } from "../../packages/world/schema.ts";
import { request, PrivateAPIError, type FamilySession } from "./client.ts";

const WorldLessonPreview = lazy(() =>
  import("../preview/world/World.tsx").then(({ WorldLessonPreview }) => ({
    default: WorldLessonPreview,
  })),
);

const collections = [
  ["domains", "街区"],
  ["concepts", "原理"],
  ["lessons", "课程"],
  ["relations", "原理之间的关系"],
  ["redirects", "入口变更"],
] as const;
type Collection = (typeof collections)[number][0];
type Preview = {
  changes: {
    from: string;
    to: string;
    added: string[];
    removed: string[];
    updated: string[];
    domainsChanged: boolean;
    conceptsChanged: boolean;
    relationsChanged: boolean;
    redirectsChanged: boolean;
  };
  lessons: number;
  domains: number;
};
type Releases = { running: string; selected: string; versions: string[] };
const keyOf = (entry: Edition[Collection][number]) =>
  "id" in entry ? entry.id : entry.from;

export default function WorldEditor({
  session,
  onDenied,
}: {
  session: FamilySession;
  onDenied: () => void;
}) {
  const [draft, setDraft] = useState<Edition | null>(null);
  const [collection, setCollection] = useState<Collection>("lessons");
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [releases, setReleases] = useState<Releases | null>(null);
  const [rollback, setRollback] = useState("");
  const [checked, setChecked] = useState<{
    draft: Edition;
    preview: Preview;
  } | null>(null);
  const result = checked?.draft === draft ? (checked?.preview ?? null) : null;
  const lesson =
    result && collection === "lessons" ? draft?.lessons[index] : undefined;
  const concept =
    lesson && draft?.concepts.find(({ id }) => id === lesson.conceptId);
  const setRecord = (content: Edition, key: Collection, at: number) => {
    setIndex(at);
    setInput(JSON.stringify(content[key][at] ?? {}, null, 2));
    setChecked(null);
  };
  function install(edition: Edition) {
    if (
      !edition ||
      collections.some(
        ([key]) =>
          !Array.isArray(edition[key]) ||
          edition[key].some(
            (entry) =>
              !entry || typeof entry !== "object" || Array.isArray(entry),
          ),
      )
    )
      throw Error("FORMAT");
    setDraft(edition);
    setRecord(edition, collection, 0);
  }
  function deny(error: unknown) {
    if (error instanceof PrivateAPIError && [401, 403].includes(error.status))
      onDenied();
    else if (error instanceof PrivateAPIError && error.status === 409)
      setMessage("目标版本已存在或当前版本已改变。请先刷新版本列表。");
    else setMessage("无法读取或校验。请检查版本、编号和引用后重试。");
  }
  async function load() {
    setBusy(true);
    try {
      const edition = await request<Edition>("/parent/world/edition", {
        session,
      });
      install(edition);
      setMessage("已载入当前版本。若要发布修改，请填入新版本号。");
    } catch (error) {
      deny(error);
    } finally {
      setBusy(false);
    }
  }
  function edit(remove = false) {
    if (!draft) return;
    try {
      const next = structuredClone(draft);
      if (remove) next[collection].splice(index, 1);
      else {
        const record = JSON.parse(input);
        if (!record || typeof record !== "object" || Array.isArray(record))
          throw Error("FORMAT");
        next[collection][index] = record;
      }
      setDraft(next);
      setRecord(next, collection, Math.min(index, next[collection].length));
      setMessage(remove ? "已从草稿移除。" : "已应用到草稿。");
    } catch {
      setMessage("这一条 JSON 无法读取，请先修正格式。");
    }
  }
  async function validate() {
    if (!draft) return;
    setBusy(true);
    setChecked(null);
    try {
      const preview = await request<Preview>("/parent/world/preview", {
        method: "POST",
        body: draft,
        session,
      });
      setChecked({ draft, preview });
      setMessage("草稿通过结构及版本校验，可导出给发布流程。");
    } catch (error) {
      deny(error);
    } finally {
      setBusy(false);
    }
  }
  async function refreshReleases() {
    try {
      const current = await request<Releases>("/parent/world/releases", {
        session,
      });
      setReleases(current);
      setRollback("");
    } catch (error) {
      deny(error);
    }
  }
  async function changeRelease(action: "publish" | "rollback") {
    const publishing = action === "publish";
    const target = publishing ? result?.changes.to : rollback;
    const expected = publishing ? result?.changes.from : releases?.selected;
    if (!target || !expected || (publishing && !draft)) return;
    if (
      !window.confirm(
        (publishing ? "发布" : "回退至") +
          " " +
          target +
          "？新版会在学习家园下次重启后生效。",
      )
    )
      return;
    setBusy(true);
    try {
      const current = await request<Releases>("/parent/world/" + action, {
        method: "POST",
        session,
        body: publishing ? { expected, edition: draft } : { expected, target },
      });
      setReleases(current);
      setRollback("");
      setChecked(null);
      setMessage("课程包已选为 " + current.selected + "，重启学习家园后生效。");
    } catch (error) {
      deny(error);
    } finally {
      setBusy(false);
    }
  }
  function download() {
    if (!draft || !result) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(draft, null, 2) + "\n"], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "world-edition-" + result.changes.to + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <details className="parent-project">
      <summary>编辑认识世界课程包</summary>
      <p>
        修改街区、原理或课程后，先校验并查看差异，再确认发布。学习家园下次重启时加载所选版本。
      </p>
      <button
        type="button"
        disabled={busy || !!draft}
        onClick={() => void load()}
      >
        载入当前课程包
      </button>
      <label>
        或导入课程 JSON 文件
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            try {
              if (file.size > 2_000_000) throw Error("SIZE");
              install(JSON.parse(await file.text()));
              setMessage("已载入草稿，可以查看或修改条目。");
            } catch {
              setMessage("请使用不超过 2 MB 的认识世界课程 JSON 文件。");
            }
            event.target.value = "";
          }}
        />
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={() => void refreshReleases()}
      >
        查看发布与回退版本
      </button>
      {releases && (
        <div>
          <p>
            运行中 {releases.running} · 下次启动 {releases.selected}
          </p>
          <label>
            回退目标版本
            <select
              value={rollback}
              onChange={(event) => setRollback(event.target.value)}
              disabled={busy}
            >
              <option value="">请选择</option>
              {releases.versions
                .filter((id) => id !== releases.selected)
                .map((id) => (
                  <option key={id}>{id}</option>
                ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy || !rollback}
            onClick={() => void changeRelease("rollback")}
          >
            确认回退
          </button>
        </div>
      )}
      {draft && (
        <>
          <label>
            草稿版本号
            <input
              value={draft.edition}
              onChange={(event) => {
                setDraft({ ...draft, edition: event.target.value });
                setChecked(null);
              }}
            />
          </label>
          <label>
            编辑类别
            <select
              value={collection}
              onChange={(event) => {
                const key = event.target.value as Collection;
                setCollection(key);
                setRecord(draft, key, 0);
              }}
            >
              {collections.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            选择条目
            <select
              value={index}
              onChange={(event) =>
                setRecord(draft, collection, Number(event.target.value))
              }
            >
              {draft[collection].map((entry, at) => (
                <option key={at} value={at}>
                  {keyOf(entry)}
                  {"title" in entry ? " · " + entry.title : ""}
                </option>
              ))}
              <option value={draft[collection].length}>新增一条</option>
            </select>
          </label>
          <label>
            条目 JSON
            <textarea
              rows={14}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setChecked(null);
              }}
            />
          </label>
          <button type="button" onClick={() => edit()}>
            应用条目修改
          </button>
          <button
            type="button"
            disabled={index >= draft[collection].length}
            onClick={() => edit(true)}
          >
            从草稿移除条目
          </button>
          <button
            type="button"
            disabled={
              busy ||
              input !== JSON.stringify(draft[collection][index] ?? {}, null, 2)
            }
            onClick={() => void validate()}
          >
            校验并查看差异
          </button>
          {result && (
            <>
              <p>
                {result.changes.from} → {result.changes.to}，{result.domains}{" "}
                个街区、{result.lessons} 节已开放课程。
              </p>
              <dl>
                <dt>新增开放课程</dt>
                <dd>{result.changes.added.join("、") || "无"}</dd>
                <dt>停止开放的课程</dt>
                <dd>{result.changes.removed.join("、") || "无"}</dd>
                <dt>更新课程</dt>
                <dd>{result.changes.updated.join("、") || "无"}</dd>
                <dt>其他变动</dt>
                <dd>
                  {[
                    result.changes.domainsChanged && "街区",
                    result.changes.conceptsChanged && "原理",
                    result.changes.relationsChanged && "原理关系",
                    result.changes.redirectsChanged && "入口",
                  ]
                    .filter(Boolean)
                    .join("、") || "无"}
                </dd>
              </dl>
              {lesson && concept && (
                <details>
                  <summary>按学生页面预览本课</summary>
                  <Suspense fallback={<p role="status">正在打开课堂预览…</p>}>
                    <WorldLessonPreview
                      key={lesson.id + "/" + lesson.contentVersion}
                      lesson={lesson}
                      concept={concept}
                    />
                  </Suspense>
                </details>
              )}
              <button type="button" onClick={download}>
                导出校验后的草稿
              </button>
              <button
                type="button"
                disabled={busy || result.changes.from === result.changes.to}
                onClick={() => void changeRelease("publish")}
              >
                确认发布
              </button>
            </>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
