import { useState, type ComponentType, type ReactNode } from "react";
import {
  ArrowUpRight,
  Brain,
  BriefcaseBusiness,
  Building2,
  Coins,
  Compass,
  GitFork,
  Handshake,
  Hourglass,
  List,
  Map as MapIcon,
  MessagesSquare,
  Scale,
  Search,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import searchEntries from "virtual:world-search";
import type { Lesson, WorldDomain } from "../../../packages/world/schema.ts";
import "./districts.css";

const buildings: Record<string, [string, LucideIcon]> = {
  brain: ["greenhouse", Brain],
  handshake: ["cottages", Handshake],
  "messages-square": ["theatre", MessagesSquare],
  coins: ["market", Coins],
  briefcase: ["workshop", BriefcaseBusiness],
  users: ["arena", UsersRound],
  "building-2": ["hall", Building2],
  scale: ["courthouse", Scale],
  search: ["observatory", Search],
  "git-fork": ["station", GitFork],
  hourglass: ["clocktower", Hourglass],
  compass: ["lighthouse", Compass],
};

function Landmark({ domain, count }: { domain: WorldDomain; count: number }) {
  const [building, Symbol] = buildings[domain.icon] ?? ["hall", MapIcon];
  return (
    <a
      href={"/world/domains/" + domain.id}
      className="world-landmark district-stop"
    >
      <span
        className={"district-model district-" + building}
        aria-hidden="true"
      >
        <span className="district-foundation" />
        <span className="district-wing" />
        <span className="district-facade">
          <span className="district-roof" />
          <Symbol className="district-sign" strokeWidth={2} />
          <span className="district-door" />
        </span>
        <span className="district-tree" />
      </span>
      <strong>{domain.childTitle}</strong>
      <small data-offered={count > 0}>
        {count ? count + " 节试学课" : "暂无试学课"}
      </small>
    </a>
  );
}

type DistrictsProps = {
  domains: WorldDomain[];
  lessonsByDomain: ReadonlyMap<string, Lesson[]>;
  lessonById: ReadonlyMap<string, Lesson>;
  LessonList: ComponentType<{ lessons: Lesson[] }>;
  PageControls: ComponentType<{
    page: number;
    count: number;
    onChange: (page: number) => void;
  }>;
  children?: ReactNode;
};

export default function WorldDistricts({
  domains,
  lessonsByDomain,
  lessonById,
  LessonList,
  PageControls,
  children,
}: DistrictsProps) {
  const [view, setView] = useState<"map" | "list">("map");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const term = query.trim().toLowerCase();
  const filtered = term
    ? domains.filter((domain) =>
        [domain.childTitle, domain.title, domain.question]
          .join(" ")
          .toLowerCase()
          .includes(term),
      )
    : domains;
  const matches = term
    ? searchEntries
        .filter((entry) => entry.search.includes(term))
        .flatMap(({ id }) => lessonById.get(id) ?? [])
    : [];
  const pageSize = 12;
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
  return (
    <>
      <section className="atlas-districts" aria-labelledby="world-map-title">
        <header className="district-bar">
          <h2 id="world-map-title">街区地图</h2>
          <div className="district-tools">
            <label className="district-search">
              <Search aria-hidden="true" size={17} />
              <input
                type="search"
                aria-label="搜索课程或街区"
                placeholder="搜索课程或街区"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            <div
              className="district-switch"
              role="group"
              aria-label="目录显示方式"
            >
              <button
                type="button"
                aria-pressed={view === "map"}
                onClick={() => setView("map")}
              >
                <MapIcon size={15} aria-hidden="true" />
                地图
              </button>
              <button
                type="button"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                <List size={16} aria-hidden="true" />
                列表
              </button>
            </div>
          </div>
        </header>
        {term && (
          <p className="district-results" role="status">
            找到 {matches.length} 节试学课、{filtered.length} 个街区。
          </p>
        )}
        {matches.length > 0 && <LessonList key={term} lessons={matches} />}
        {visible.length > 0 &&
          (view === "map" ? (
            <div className="district-sheet">
              <ul className="district-town" aria-label="可探索的街区">
                {visible.map((domain) => (
                  <li key={domain.id}>
                    <Landmark
                      domain={domain}
                      count={lessonsByDomain.get(domain.id)?.length ?? 0}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ul className="world-domain-list district-index">
              {visible.map((domain) => {
                const [, Symbol] = buildings[domain.icon] ?? ["hall", MapIcon];
                return (
                  <li key={domain.id}>
                    <a href={"/world/domains/" + domain.id}>
                      <Symbol
                        aria-hidden="true"
                        className="district-index-icon"
                        size={23}
                      />
                      <span>
                        <strong>{domain.childTitle}</strong>
                        <span>{domain.question}</span>
                      </span>
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ul>
          ))}
        {term && !matches.length && !filtered.length && (
          <p className="world-empty">没有找到，可以换个词试试。</p>
        )}
        <PageControls page={page} count={filtered.length} onChange={setPage} />
      </section>
      {!term && children}
    </>
  );
}
