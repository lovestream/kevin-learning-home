import { useEffect, useMemo, useState } from "react";
import catalog from "virtual:world-catalog";
import searchEntries from "virtual:world-search";
import type { Lesson, WorldDomain } from "../../../packages/world/schema.ts";
import Activity, { Choice } from "./Activity.tsx";
import "./world.css";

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
const symbols: Record<string, string> = {
  brain: "◉",
  handshake: "∞",
  "messages-square": "❞",
  coins: "¥",
  briefcase: "▣",
  users: "✿",
  "building-2": "▦",
  scale: "≍",
  search: "⌕",
  "git-fork": "⑂",
  hourglass: "◒",
  compass: "✥",
};
const categories: Record<Lesson["art"], string> = {
  ruler: "同一个动作，三个场景",
  bridge: "同学和老师在看什么",
  budget: "一份预算，三个计划",
  teams: "同样两队，换条规则",
  time: "十分钟怎样分",
  evidence: "从两行记录找线索",
  trust: "一件归还的约定",
  paper: "一次只改一件事",
};

function Art({ kind }: { kind: Lesson["art"] }) {
  return (
    <div className={"world-art world-art-" + kind} aria-hidden="true">
      {kind === "ruler" ? (
        <>
          <span className="world-art-note">蓝笔在哪？</span>
          <i className="world-paper-slip" />
          <i className="world-ruler-mark" />
          <i className="world-pencil" />
        </>
      ) : kind === "bridge" || kind === "paper" ? (
        <>
          <i className="world-book left" />
          <i className="world-book right" />
          <i className="world-folded-paper" />
          <span className="world-erasers">▪ ▪ ▪ ▪</span>
        </>
      ) : kind === "budget" ? (
        <>
          <i className="world-folder">书</i>
          <i className="world-coin">¥</i>
          <i className="world-folder behind">存</i>
        </>
      ) : kind === "teams" ? (
        <>
          <i className="world-tower left" />
          <i className="world-tower right" />
          <span className="world-art-note">同场比赛</span>
        </>
      ) : kind === "time" ? (
        <>
          <i className="world-dial">
            10<span>分钟</span>
          </i>
          <span className="world-court" />
        </>
      ) : kind === "evidence" ? (
        <>
          <div className="world-evidence-slip">
            <span>观察</span>
            <b>？</b>
          </div>
          <div className="world-evidence-slip second">
            <span>线索</span>
            <b>⌕</b>
          </div>
        </>
      ) : (
        <>
          <i className="world-dial">
            ✓<span>如约归还</span>
          </i>
          <span className="world-art-note">星期三</span>
        </>
      )}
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
  return lessons.length ? (
    <>
      <ul className="world-lesson-list">
        {lessons.slice(page * pageSize, (page + 1) * pageSize).map((lesson) => (
          <li key={lesson.id}>
            <a href={"/world/lessons/" + lesson.id}>
              <Art kind={lesson.art} />
              <div className="world-lesson-caption">
                <small>{categories[lesson.art]}</small>
                <strong>{lesson.title}</strong>
                <p>{lesson.hook}</p>
                <span aria-hidden="true">↗</span>
              </div>
            </a>
          </li>
        ))}
      </ul>
      <PageControls page={page} count={lessons.length} onChange={setPage} />
    </>
  ) : (
    <p className="world-empty">
      这一区还没有开放试学课。可以先到其他街区逛逛。
    </p>
  );
}

function Landmark({ domain }: { domain: WorldDomain }) {
  return (
    <a href={"/world/domains/" + domain.id} className="world-landmark">
      <div className="world-landmark-shape" aria-hidden="true">
        <span>{symbols[domain.icon] ?? "◇"}</span>
      </div>
      <strong>{domain.childTitle}</strong>
      <small>
        {lessonsByDomain.has(domain.id)
          ? lessonsByDomain.get(domain.id)!.length + " 节试学课"
          : "暂无试学课"}
      </small>
    </a>
  );
}

function MapPage() {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"map" | "list">("map");
  const [mapPage, setMapPage] = useState(0);
  const keyword = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      keyword
        ? searchEntries
            .filter((entry) => entry.search.includes(keyword))
            .map(({ id }) => lessonById.get(id)!)
        : [],
    [keyword],
  );
  const domains = keyword
    ? catalog.domains.filter((d) =>
        [d.childTitle, d.title, d.question]
          .join(" ")
          .toLowerCase()
          .includes(keyword),
      )
    : catalog.domains;
  const start = catalog.lessons[0];
  return (
    <>
      <header className="world-atlas">
        <div className="world-atlas-copy">
          <h1>认识世界</h1>
          <p>
            朋友为什么愿意帮忙？分球场的时间怎么算公平？从熟悉的小事出发，试着看懂人和社会。
          </p>
          {start && (
            <a
              className="world-link-button"
              href={"/world/lessons/" + start.id}
            >
              开始试学 <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
        <div className="world-city" aria-hidden="true">
          <i className="world-city-sun" />
          <i className="world-city-house" />
          <i className="world-city-hall" />
          <i className="world-city-tower" />
          <i className="world-city-road" />
        </div>
      </header>
      <section aria-labelledby="world-map-title" className="world-map-area">
        <header className="world-section-head">
          <h2 id="world-map-title">选一个街区</h2>
          <div className="world-toggle" role="group" aria-label="目录显示方式">
            <button
              type="button"
              aria-pressed={view === "map"}
              onClick={() => setView("map")}
            >
              地图
            </button>
            <button
              type="button"
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
            >
              列表
            </button>
          </div>
        </header>
        <label className="world-search">
          搜索课程或街区
          <input
            type="search"
            placeholder="例如：借尺子、预算、公平"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setMapPage(0);
            }}
          />
        </label>
        {keyword && (
          <p role="status">
            找到 {matches.length} 节试学课、{domains.length} 个街区。
          </p>
        )}
        {keyword && matches.length > 0 && (
          <LessonList key={keyword} lessons={matches} />
        )}
        {domains.length > 0 && (
          <ul
            className={view === "map" ? "world-landmarks" : "world-domain-list"}
          >
            {domains
              .slice(mapPage * pageSize, (mapPage + 1) * pageSize)
              .map((domain) => (
                <li key={domain.id}>
                  {view === "map" ? (
                    <Landmark domain={domain} />
                  ) : (
                    <a href={"/world/domains/" + domain.id}>
                      <strong>{domain.childTitle}</strong>
                      <span>{domain.question}</span>
                    </a>
                  )}
                </li>
              ))}
          </ul>
        )}
        {keyword && matches.length === 0 && domains.length === 0 && (
          <p className="world-empty">没有找到，可以换个词试试。</p>
        )}
        <PageControls
          page={mapPage}
          count={domains.length}
          onChange={setMapPage}
        />
      </section>
      {!keyword && (
        <section className="world-trials">
          <header className="world-section-head">
            <h2>现在可以试学</h2>
            <a href="/world/discoveries">全部 {catalog.lessons.length} 节课</a>
          </header>
          <LessonList lessons={catalog.lessons.slice(0, 4)} />
        </section>
      )}
    </>
  );
}

function LessonPage({ lesson }: { lesson: Lesson }) {
  const concept = conceptById.get(lesson.conceptId)!;
  const domain = domainById.get(concept.domainIds[0]);
  return (
    <>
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
        <Art kind={lesson.art} />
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
      <footer className="world-footer">
        <p>这是试学课。作答和观察只留在当前页，离开或刷新后清空。</p>
        {lesson.math && (
          <a href={"/subjects/math/lessons/" + lesson.math.lessonId}>
            {lesson.math.label} →
          </a>
        )}
        <a href={"/world/concepts/" + concept.id}>了解「{concept.title}」</a>
        <a href="/world/discoveries">继续挑一节课 →</a>
      </footer>
    </>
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

function Page({ path }: { path: string }) {
  if (path === "/world" || path === "/subjects/world") return <MapPage />;
  if (path === "/world/discoveries")
    return (
      <Collection title="试学课目录">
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
    return <LessonPage key={lesson.id} lesson={lesson} />;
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

export default function World({ path }: { path: string }) {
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
      <Page path={current} />
    </div>
  );
}
