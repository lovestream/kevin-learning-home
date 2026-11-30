import { useEffect, useState } from "react";
import catalog from "virtual:world-catalog";
import WorldDistricts from "./WorldDistricts.tsx";
import { ArrowRight, ArrowUpRight, ChevronRight, MapPin } from "lucide-react";
import type { Lesson } from "../../../packages/world/schema.ts";
import Activity, { Choice } from "./Activity.tsx";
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

const plateUrls: Record<Lesson["art"], string> = {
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
function Art({
  kind,
  eager = false,
}: {
  kind: Lesson["art"];
  eager?: boolean;
}) {
  return (
    <div className={"world-art world-art-" + kind}>
      <img
        src={plateUrls[kind]}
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
                <span aria-hidden="true">
                  <ArrowUpRight size={19} />
                </span>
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
                开始试学 <ArrowRight size={18} aria-hidden="true" />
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
            <h2>现在可以试学</h2>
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
        <Art kind={lesson.art} eager />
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
