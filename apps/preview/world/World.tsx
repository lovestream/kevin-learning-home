import { useEffect, useRef, useState } from "react";
import catalog from "virtual:world-catalog";
import WorldDistricts from "./WorldDistricts.tsx";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  MapPin,
  MessagesSquare,
  Route,
  NotebookPen,
  Scale,
  Search,
  Speech,
} from "lucide-react";
import { worldLessonHistoryRoute } from "../../../packages/world/rules.ts";
import type { Lesson } from "../../../packages/world/schema.ts";
import Activity, { Choice, WorldActivityLog } from "./Activity.tsx";
import type {
  WorldAction,
  WorldCommand,
  WorldObservation,
} from "../../../packages/world/record.ts";
import "./world.css";
import "./lesson.css";

const domainById = new Map(
  catalog.domains.map((domain) => [domain.id, domain]),
);
const lessonById = new Map(
  catalog.lessons.map((lesson) => [lesson.id, lesson]),
);
const conceptById = new Map(
  catalog.concepts.map((concept) => [concept.id, concept]),
);
const lessonsByDomain = new Map<string, Lesson[]>();
const lessonsByConcept = new Map<string, Lesson[]>();
for (const lesson of catalog.lessons) {
  lessonsByConcept.set(lesson.conceptId, [
    ...(lessonsByConcept.get(lesson.conceptId) ?? []),
    lesson,
  ]);
  for (const id of conceptById.get(lesson.conceptId)?.domainIds ?? []) {
    lessonsByDomain.set(id, [...(lessonsByDomain.get(id) ?? []), lesson]);
  }
}
type IllustratedCover = Exclude<Lesson["art"], "notebook">;
const categories: Record<IllustratedCover, string> = {
  ruler: "同一个动作，三个场景",
  bridge: "同学和老师在看什么",
  budget: "一份预算，三个计划",
  teams: "同样两队，换条规则",
  time: "十分钟怎样分",
  evidence: "从两行记录找线索",
  trust: "一件归还的约定",
  paper: "一次只改一件事",
};

const plateUrls: Record<IllustratedCover, string> = {
  ruler: new URL("./art/ruler.webp", import.meta.url).href,
  trust: new URL("./art/trust.webp", import.meta.url).href,
  bridge: new URL("./art/bridge.webp", import.meta.url).href,
  budget: new URL("./art/budget.webp", import.meta.url).href,
  teams: new URL("./art/teams.webp", import.meta.url).href,
  time: new URL("./art/time.webp", import.meta.url).href,
  evidence: new URL("./art/evidence.webp", import.meta.url).href,
  paper: new URL("./art/paper.webp", import.meta.url).href,
};
const neighborhood = new URL("./art/neighborhood.webp", import.meta.url).href;
const activities = {
  "scenario-choice": { label: "选择与后果", Icon: Route },
  "role-perspective": { label: "换个视角", Icon: MessagesSquare },
  "social-simulation": { label: "规则实验", Icon: Scale },
  "information-detective": { label: "线索调查", Icon: Search },
  "expression-negotiation": { label: "表达与协商", Icon: Speech },
  "real-life-practice": { label: "观察手记", Icon: NotebookPen },
} as const;

function SceneNotes({ lesson }: { lesson: Lesson }) {
  const action = lesson.interaction;
  if (action.engine === "information-detective" && action.observations) {
    const { headers, rows } = action.observations;
    return (
      <div className="world-cover-record">
        <span />
        {headers.map((header, index) => (
          <b key={index}>{header}</b>
        ))}
        {rows
          .slice(0, 2)
          .flatMap(({ label, values }, row) => [
            <b key={row + "-label"}>{label}</b>,
            ...values.map((value, column) => (
              <span key={row + "-" + column}>{value}</span>
            )),
          ])}
      </div>
    );
  }
  if (action.engine === "information-detective") {
    return <span className="world-cover-prompt">{action.prompt}</span>;
  }
  const labels =
    action.engine === "role-perspective"
      ? action.scenes[0].roles.map(({ name }) => name)
      : action.engine === "social-simulation" && action.model.mode === "rules"
        ? action.model.people
        : action.engine === "social-simulation"
          ? action.model.mode === "budget"
            ? action.model.items.map(({ name }) => name)
            : []
          : action.options.map(({ label }) => label);
  return (
    <div className="world-cover-alternatives">
      {labels.slice(0, 2).map((label, index) => (
        <span key={index}>{label}</span>
      ))}
    </div>
  );
}

function Art({ lesson, eager = false }: { lesson: Lesson; eager?: boolean }) {
  if (lesson.art === "notebook") {
    const concept = conceptById.get(lesson.conceptId)!;
    const { Icon } = activities[lesson.interaction.engine];
    return (
      <div
        className="world-art world-art-notebook"
        data-domain={concept.domainIds[0]}
        aria-hidden="true"
      >
        <div className="world-cover-page">
          <div className="world-cover-topic">
            <Icon size={25} strokeWidth={1.6} />
            <span>{concept.title}</span>
          </div>
          <SceneNotes lesson={lesson} />
        </div>
      </div>
    );
  }
  return (
    <div className={"world-art world-art-" + lesson.art}>
      <img
        src={plateUrls[lesson.art]}
        alt=""
        width={764}
        height={252}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
      />
    </div>
  );
}

const pageSize = 12;

function PageControls({
  page,
  count,
  onChange,
}: {
  page: number;
  count: number;
  onChange: (page: number) => void;
}) {
  return (
    count > pageSize && (
      <div className="world-pagination">
        <button
          className="world-subtle"
          type="button"
          disabled={page === 0}
          onClick={() => onChange(page - 1)}
        >
          上一页
        </button>
        <span aria-live="polite">
          第 {page + 1} 页，共 {Math.ceil(count / pageSize)} 页
        </span>
        <button
          className="world-subtle"
          type="button"
          disabled={(page + 1) * pageSize >= count}
          onClick={() => onChange(page + 1)}
        >
          下一页
        </button>
      </div>
    )
  );
}

function LessonList({ lessons }: { lessons: Lesson[] }) {
  const [page, setPage] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  return lessons.length ? (
    <>
      <ul
        className="world-lesson-list"
        ref={list}
        tabIndex={-1}
        aria-label="课程列表"
      >
        {lessons.slice(page * pageSize, (page + 1) * pageSize).map((lesson) => (
          <li key={lesson.id}>
            <a href={"/world/lessons/" + lesson.id}>
              <Art lesson={lesson} />
              <div className="world-lesson-caption">
                <small>
                  {lesson.art === "notebook"
                    ? activities[lesson.interaction.engine].label
                    : categories[lesson.art]}
                </small>
                <strong>{lesson.title}</strong>
                <p>{lesson.hook}</p>
                <span aria-hidden="true">
                  <ArrowUpRight size={19} />
                </span>
              </div>
            </a>
          </li>
        ))}
      </ul>
      <PageControls
        page={page}
        count={lessons.length}
        onChange={(nextPage) => {
          setPage(nextPage);
          list.current?.focus({ preventScroll: true });
          list.current?.scrollIntoView({ block: "start" });
        }}
      />
    </>
  ) : (
    <p className="world-empty">这一区还没有开放课程。可以先到其他街区逛逛。</p>
  );
}

function MapPage() {
  const start = catalog.lessons[0];
  const stops = [
    { art: "time", place: "球场", position: "court" },
    { art: "budget", place: "集市", position: "market" },
    { art: "bridge", place: "纸桥展", position: "bridge" },
  ] as const;
  return (
    <>
      <header className="world-atlas">
        <div className="world-atlas-copy">
          <h1>认识世界</h1>
          <p>
            朋友为什么愿意帮忙？球场只剩十分钟，怎么分才公平？走进街区，从身边的小事开始想。
          </p>
          <div className="world-atlas-actions">
            {start && (
              <a
                className="world-link-button"
                href={"/world/lessons/" + start.id}
              >
                开始学习 <ArrowRight size={18} aria-hidden="true" />
              </a>
            )}
            <a className="world-all-link" href="/world/discoveries">
              浏览全部课程
              <ChevronRight size={16} aria-hidden="true" />
            </a>
          </div>
        </div>
        <div className="world-panorama">
          <img
            width={1344}
            height={896}
            src={neighborhood}
            fetchPriority="high"
            alt="河边的社区里，有孩子打球、逛集市，也有人围着桌子看纸桥展。"
          />
          {stops.map(({ art, place, position }) => {
            const lesson = catalog.lessons.find((entry) => entry.art === art);
            return (
              lesson && (
                <a
                  className={"world-place world-place-" + position}
                  key={art}
                  href={"/world/lessons/" + lesson.id}
                  aria-label={place + "，" + lesson.title}
                >
                  <MapPin size={15} aria-hidden="true" />
                  {place}
                  <ChevronRight size={13} aria-hidden="true" />
                </a>
              )
            );
          })}
        </div>
      </header>
      <WorldDistricts
        domains={catalog.domains}
        lessonsByDomain={lessonsByDomain}
        lessonById={lessonById}
        LessonList={LessonList}
        PageControls={PageControls}
      >
        <section className="world-trials">
          <header className="world-section-head">
            <h2>从这些故事开始</h2>
            <a href="/world/discoveries">
              全部 {catalog.lessons.length} 节课{" "}
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          </header>
          <LessonList lessons={catalog.lessons.slice(0, 4)} />
        </section>
      </WorldDistricts>
    </>
  );
}

function EnglishLink({
  reference,
}: {
  reference: NonNullable<Lesson["english"]>;
}) {
  const [matched, setMatched] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const get = async (path: string) => {
      const response = await fetch("/preview-api/v1/english/" + path, {
        signal: controller.signal,
        credentials: "omit",
      });
      if (!response.ok) throw Error("ENGLISH_CONTENT_UNAVAILABLE");
      return response.json();
    };
    void get("catalog")
      .then(async (catalog) => {
        if (
          catalog.contentVersion !== reference.contentVersion ||
          !catalog.groups.some(
            (row: { id: string; bankId: string }) =>
              row.id === reference.groupId && row.bankId === reference.bankId,
          )
        )
          return;
        const group = await get(
          "groups/" + encodeURIComponent(reference.groupId),
        );
        if (
          !controller.signal.aborted &&
          group.cards.some(
            (card: { id: string }) => card.id === reference.wordId,
          )
        )
          setMatched(true);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [reference]);
  return matched ? (
    <a
      href={
        "/subjects/english?" +
        new URLSearchParams({
          bank: reference.bankId,
          group: reference.groupId,
          word: reference.wordId,
        })
      }
    >
      {reference.label} →
    </a>
  ) : null;
}

type WorldPersistence = {
  save: (command: WorldCommand) => Promise<WorldObservation>;
  saved: WorldObservation[];
};
function SavedWork({
  lesson,
  persistence,
  log,
  onSaved,
}: {
  lesson: Lesson;
  persistence: WorldPersistence;
  log: WorldAction[];
  onSaved: (count: number) => void;
}) {
  const [reflection, setReflection] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const attemptId = useRef(crypto.randomUUID());
  const pending = useRef<{
    count: number;
    command: WorldCommand;
    reflection: string;
  } | null>(null);
  async function save() {
    if (busy) return;
    const text = reflection.trim();
    if (!pending.current) {
      const actions = log.slice(0, text ? 39 : 40);
      const count = actions.length;
      if (text) actions.push({ kind: "reflection", text });
      if (!actions.length) return;
      pending.current = {
        count,
        reflection,
        command: {
          requestId: crypto.randomUUID(),
          attemptId: attemptId.current,
          expectedRevision: revision,
          lessonId: lesson.id,
          contentVersion: lesson.contentVersion,
          actions,
        },
      };
    }
    const batch = pending.current;
    setBusy(true);
    try {
      const stored = await persistence.save(batch.command);
      setRevision(stored.revision);
      setReflection((current) => (current === batch.reflection ? "" : current));
      onSaved(batch.count);
      pending.current = null;
      setMessage("这一批课内记录已保存。");
    } catch {
      setMessage("暂时未确认保存。再点一次会重试同一批记录。");
    } finally {
      setBusy(false);
    }
  }
  const last = persistence.saved.find((row) => row.lessonId === lesson.id);
  return (
    <section className="world-block world-record">
      <h2>我的课堂记录</h2>
      <label>
        用自己的话记一句想法
        <textarea
          rows={3}
          maxLength={320}
          value={reflection}
          onChange={(event) => setReflection(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="world-primary"
        disabled={
          busy || (!log.length && !reflection.trim() && !pending.current)
        }
        onClick={() => void save()}
      >
        保存本课记录
      </button>
      {log.length > 40 && <p>一次保存最多 40 步，剩下的可以再保存。</p>}
      {last && (
        <p>
          最近一次保存于 {new Date(last.at).toLocaleString("zh-CN")}，课程版本{" "}
          {last.contentVersion}。
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}

function LessonPage({
  lesson,
  persistence,
  historical,
  draftPreview = false,
}: {
  lesson: Lesson;
  persistence?: WorldPersistence;
  draftPreview?: boolean;
  historical?: {
    concept: (typeof catalog.concepts)[number];
    domain?: (typeof catalog.domains)[number];
  };
}) {
  const [log, setLog] = useState<WorldAction[]>([]);
  const record = persistence
    ? (action: WorldAction) => setLog((current) => [...current, action])
    : undefined;
  const concept = historical?.concept ?? conceptById.get(lesson.conceptId)!;
  const domain = historical?.domain ?? domainById.get(concept.domainIds[0]);
  return (
    <WorldActivityLog.Provider value={record}>
      {historical && (
        <aside className="world-block">
          <strong>
            {draftPreview ? "草稿预览" : "课堂存档"} · {lesson.contentVersion}
          </strong>
          <p>
            {draftPreview
              ? "可以试做这节课，操作只留在预览里。"
              : "你正在回看关联的课程版本。可以在本页试做。"}
          </p>
          {!draftPreview && lessonById.has(lesson.id) && (
            <a href={"/world/lessons/" + lesson.id}>打开目前的课堂</a>
          )}
        </aside>
      )}
      <header className="world-lesson-hero">
        <div>
          {domain && (
            <a className="world-kicker" href={"/world/domains/" + domain.id}>
              {domain.childTitle}
            </a>
          )}
          <h1>{lesson.title}</h1>
          <p>{lesson.hook}</p>
          <a className="world-jump" href="#world-comparison">
            开始试一试 ↓
          </a>
        </div>
        <Art lesson={lesson} eager />
      </header>
      {lesson.blocks.map((block) => {
        switch (block) {
          case "story":
            return (
              <section key={block} className="world-block world-story-block">
                <h2>故事是这样的</h2>
                <p>{lesson.story}</p>
                <small>这是虚构的练习情境。</small>
              </section>
            );
          case "activity":
            return (
              <section
                key={block}
                id="world-comparison"
                className="world-block world-interaction"
              >
                <h2>动手想一想</h2>
                <Activity config={lesson.interaction} />
              </section>
            );
          case "idea":
            return (
              <details key={block} className="world-block world-idea">
                <summary>想明白了，再来看这个道理</summary>
                <p>{concept.principle}</p>
                <p>{concept.boundary}</p>
                <p>
                  <strong>换一种情形</strong>　{concept.counterexample}
                </p>
                {concept.sources.length > 0 && (
                  <details>
                    <summary>供家长查看的参考资料</summary>
                    <ul>
                      {concept.sources.map((source) => (
                        <li key={source.url}>
                          <a href={source.url} target="_blank" rel="noreferrer">
                            {source.title}
                          </a>{" "}
                          · {source.scope}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </details>
            );
          case "transfer":
            return (
              <section
                key={block}
                id="world-transfer"
                className="world-block world-transfer"
              >
                <h2>换件事，再试一次</h2>
                <p>{lesson.transfer.story}</p>
                <Choice
                  transfer
                  prompt={lesson.transfer.prompt}
                  options={lesson.transfer.options}
                />
              </section>
            );
          case "reflection":
            return (
              <section key={block} className="world-block world-reflection">
                <h2>用自己的话讲一次</h2>
                <p>{lesson.reflection}</p>
              </section>
            );
        }
      })}
      {persistence && (
        <SavedWork
          lesson={lesson}
          persistence={persistence}
          log={log}
          onSaved={(count) => setLog((current) => current.slice(count))}
        />
      )}
      {!historical && (
        <section className="world-block world-explore">
          <h2>把这个问题带到生活里</h2>
          <p>选一个你能亲自观察的小问题，记下第一次想法和看到的证据。</p>
          <a
            className="world-jump"
            href={
              "/explore/questions?fromWorld=" + encodeURIComponent(lesson.id)
            }
          >
            打开探索本 <ArrowRight size={17} aria-hidden="true" />
          </a>
        </section>
      )}
      <footer className="world-footer">
        {lesson.english && <EnglishLink reference={lesson.english} />}
        <p>作答和观察只留在当前页，离开或刷新后清空。</p>
        {lesson.math && (
          <a href={"/subjects/math/lessons/" + lesson.math.lessonId}>
            {lesson.math.label} →
          </a>
        )}
        {!historical && (
          <a href={"/world/concepts/" + concept.id}>了解「{concept.title}」</a>
        )}
        <a href="/world/discoveries">继续挑一节课 →</a>
      </footer>
    </WorldActivityLog.Provider>
  );
}

function Collection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <header className="world-collection">
        <h1>{title}</h1>
      </header>
      {children}
    </>
  );
}

export function WorldLessonPreview({
  lesson,
  concept,
}: {
  lesson: Lesson;
  concept: (typeof catalog.concepts)[number];
}) {
  return (
    <div className="world-page">
      <LessonPage lesson={lesson} historical={{ concept }} draftPreview />
    </div>
  );
}

function HistoricalLesson({ id, version }: { id: string; version: string }) {
  type Entry = (typeof import("virtual:world-archive").default)[string];
  const [entry, setEntry] = useState<Entry | null | undefined>();
  useEffect(() => {
    let active = true;
    const current = lessonById.get(id);
    if (current?.contentVersion === version) {
      const concept = conceptById.get(current.conceptId)!;
      setEntry({
        lesson: current,
        concept,
        domain: domainById.get(concept.domainIds[0]),
      });
    } else {
      void import("virtual:world-archive")
        .then(({ default: archive }) => {
          if (active) setEntry(archive[id + "/" + version] ?? null);
        })
        .catch(() => {
          if (active) setEntry(null);
        });
    }
    return () => {
      active = false;
    };
  }, [id, version]);
  if (entry === undefined) return <p role="status">正在打开课堂存档…</p>;
  if (entry === null)
    return (
      <Collection title="这个课程版本暂时无法打开">
        <p>记录里仍保留原来的课程编号和版本。</p>
        <a href="/world/discoveries">查看课程目录</a>
      </Collection>
    );
  return <LessonPage lesson={entry.lesson} historical={entry} />;
}

function Page({
  path,
  persistence,
}: {
  path: string;
  persistence?: WorldPersistence;
}) {
  const history = worldLessonHistoryRoute(path);
  if (history) return <HistoricalLesson key={path} {...history} />;
  if (path === "/world" || path === "/subjects/world") return <MapPage />;
  if (path === "/world/discoveries")
    return (
      <Collection title="课程目录">
        <LessonList lessons={catalog.lessons} />
      </Collection>
    );
  const [, , kind, original] = path.split("/");
  if (!original) return null;
  const id = Object.hasOwn(catalog.redirects, original)
    ? catalog.redirects[original]
    : original;
  const lesson = id && lessonById.get(id);
  const domain = id && domainById.get(id);
  const concept = id && conceptById.get(id);
  if (kind === "lessons" && lesson)
    return (
      <LessonPage key={lesson.id} lesson={lesson} persistence={persistence} />
    );
  if (kind === "concepts" && concept)
    return (
      <Collection title={concept.title}>
        <section className="world-block">
          <h2>这个道理说的是什么？</h2>
          <p>{concept.principle}</p>
          <p>{concept.boundary}</p>
          <p>{concept.counterexample}</p>
        </section>
        <LessonList lessons={lessonsByConcept.get(concept.id) ?? []} />
        {catalog.relations.some(
          ({ from, to }) => from === concept.id || to === concept.id,
        ) && (
          <section className="world-block">
            <h2>还可以一起想</h2>
            <ul>
              {[
                ...new Set(
                  catalog.relations
                    .filter(
                      ({ from, to }) =>
                        from === concept.id || to === concept.id,
                    )
                    .map(({ from, to }) => (from === concept.id ? to : from)),
                ),
              ].map((other) => (
                <li key={other}>
                  <a href={"/world/concepts/" + other}>
                    {conceptById.get(other)?.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Collection>
    );
  if (kind === "domains" && domain)
    return (
      <Collection title={domain.childTitle}>
        <p className="world-domain-question">{domain.question}</p>
        <LessonList lessons={lessonsByDomain.get(domain.id) ?? []} />
      </Collection>
    );
  return (
    <Collection title="这个页面暂时没有开放">
      <p>
        <a href="/world">返回世界地图</a>
      </p>
    </Collection>
  );
}

export default function World({
  path,
  persistence,
}: {
  path: string;
  persistence?: WorldPersistence;
}) {
  const current = path.replace(/\/$/, "");
  useEffect(() => {
    const previous = document.title;
    const [, , kind, id] = current.split("/");
    const title =
      kind === "lessons"
        ? lessonById.get(id)?.title
        : kind === "domains"
          ? domainById.get(id)?.childTitle
          : undefined;
    document.title = title ? title + "｜认识世界" : "认识世界｜学习家园";
    return () => {
      document.title = previous;
    };
  }, [current]);
  return (
    <div className="world-page" key={current}>
      <nav aria-label="认识世界当前位置" className="world-meta">
        <a href="/">学习家园</a>
        <span aria-hidden="true">/</span>
        <a
          href="/world"
          aria-current={current === "/world" ? "page" : undefined}
        >
          认识世界
        </a>
      </nav>
      <Page path={current} persistence={persistence} />
    </div>
  );
}
