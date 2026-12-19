import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  Coins,
  Gift,
  Heart,
  Home,
  Leaf,
  MessageCircle,
  Moon,
  Sparkles,
  Star,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  dailyLimit,
  decorations,
  initialGrowth,
  pets,
  placedDecorations,
  rewardValues,
  scenes,
  sceneUnlocked,
  sources,
  stages,
  stageFor,
  treats,
  type DecorationId,
  type GrowthSource,
  type GrowthView,
  type PetId,
  type SceneId,
  type TreatId,
} from "../../../packages/growth/catalog.ts";
import "./garden.css";

const localMedia = "/pet-media/";
const originalPets = {
  dongdong: {
    title: "DongDong",
    note: "爱吃冰淇淋的冬日小太阳",
    icon: "🐑",
  },
  honey: {
    title: "Honey Bee",
    note: "把每一点发现酿成甜甜的蜜",
    icon: "🐝",
  },
  ducky: {
    title: "Little Traveler",
    note: "喜欢出发，也喜欢有你一起",
    icon: "🐤",
  },
} as const;
const classicImages = {
  bubble: new URL("./art/bubble.webp", import.meta.url).href,
  sprout: new URL("./art/sprout.webp", import.meta.url).href,
  nova: new URL("./art/nova.webp", import.meta.url).href,
};
const voiceLines: Partial<Record<PetId, { text: string; file: string }[]>> = {
  dongdong: [
    { text: "DongDong 是你的冬日暖羊咩！", file: "dongdong-winter-lamb.mp3" },
    { text: "今天也会有好事发生咩！", file: "dongdong-good-day.mp3" },
    { text: "DongDong 今天也很喜欢你咩！", file: "dongdong-likes-you.mp3" },
    { text: "可以给 DongDong 买个冰淇淋咩？", file: "dongdong-icecream.mp3" },
    { text: "DongDong 爱吃冰咩！", file: "dongdong-loves-ice.mp3" },
    { text: "DongDong 很有主见的咩！", file: "dongdong-own-mind.mp3" },
  ],
  honey: [
    { text: "勤劳的小蜜蜂来了咩！", file: "honey-hello.mp3" },
    { text: "变成小蜜蜂，也很喜欢你咩！", file: "honey-likes-you.mp3" },
    { text: "你和蜜糖一样甜呢！", file: "honey-sweet.mp3" },
    { text: "DongDong 给你采了一枝花。", file: "honey-flower.mp3" },
  ],
  ducky: [
    { text: "做 DongDong 的旅行搭子咩？", file: "ducky-travel.mp3" },
    { text: "门前大桥下，游过一群咩～", file: "ducky-bridge.mp3" },
    { text: "DongDong 在蛋仔岛有很多好朋友呢～", file: "ducky-friends.mp3" },
    { text: "太阳公公把我热化了咩！", file: "ducky-sun.mp3" },
    { text: "无论做什么，都不许放弃咩！", file: "ducky-keep-going.mp3" },
  ],
};
const tabs = [
  { id: "bag", title: "零食背包", icon: Gift },
  { id: "friends", title: "伙伴图鉴", icon: Heart },
  { id: "home", title: "布置小屋", icon: Home },
  { id: "memories", title: "我们的回忆", icon: Sparkles },
] as const;
const routes: Record<
  GrowthSource,
  { href: string; icon: string; description: string }
> = {
  math: {
    href: "/subjects/math",
    icon: "🌱",
    description: "自己想，首答正确，全程没用提示。",
  },
  english: {
    href: "/subjects/english",
    icon: "🔤",
    description: "独立拼写，第一次就拼对整个词。",
  },
  world: {
    href: "/world",
    icon: "🧭",
    description: "做完活动、迁移、复述，再请家长一起看。",
  },
  explore: {
    href: "/explore",
    icon: "🔎",
    description: "自己提问、观察和反思，再请家长一起看。",
  },
};
const date = new Intl.DateTimeFormat("zh-CN", {
  month: "short",
  day: "numeric",
  timeZone: "Asia/Shanghai",
});
const legacyIds = Object.keys(classicImages) as (keyof typeof classicImages)[];
const eggyIds = Object.keys(originalPets) as (keyof typeof originalPets)[];
const foodIds = Object.keys(treats) as TreatId[];
const furnishingIds = Object.keys(decorations) as DecorationId[];
const sceneIds = Object.keys(scenes) as SceneId[];
const foodMime = "application/kevin-food";

export type GardenAction =
  | { kind: "select" | "adopt"; petId: PetId }
  | { kind: "buy"; treatId: TreatId }
  | { kind: "feed" | "buy-and-feed"; petId: PetId; treatId: TreatId }
  | { kind: "decorate"; decorationId: DecorationId; placed: boolean }
  | { kind: "scene"; sceneId: SceneId };

function artFor(pet: PetId, hasMedia: boolean) {
  if (Object.hasOwn(classicImages, pet))
    return classicImages[pet as keyof typeof classicImages];
  return hasMedia ? localMedia + pet + ".png" : undefined;
}

function Portrait({
  pet,
  media,
  large = false,
}: {
  pet: PetId;
  media: boolean;
  large?: boolean;
}) {
  const src = artFor(pet, media);
  return (
    <span className={`pet-image official-pet ${large ? "large" : "medium"}`}>
      {src ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        originalPets[pet as keyof typeof originalPets].icon
      )}
    </span>
  );
}

function Snack({ id, media }: { id: TreatId; media: boolean }) {
  return id === "icecream" && media ? (
    <img src={localMedia + "icecream.png"} alt="" draggable={false} />
  ) : (
    <>{treats[id].icon}</>
  );
}

export default function Garden({
  view,
  manage,
  busy = false,
  message,
  retry,
  ledger,
  familyAvailable = false,
  bankDemo = false,
}: {
  view?: GrowthView;
  manage?: (action: GardenAction) => Promise<boolean>;
  busy?: boolean;
  message?: string;
  retry?: () => void;
  ledger?: ReactNode;
  familyAvailable?: boolean;
  bankDemo?: boolean;
}) {
  const state = view?.state ?? initialGrowth();
  const enabled = !!view?.state.enabled && !!manage;
  const [previewPet, setPreviewPet] = useState<PetId>("dongdong");
  const [previewScene, setPreviewScene] = useState<SceneId>("meadow");
  const [fedInPreview, setFedInPreview] = useState<PetId | null>(null);
  const active = enabled ? state.active : previewPet;
  const scene = enabled ? (state.scene ?? "meadow") : previewScene;
  const pet = pets[active];
  const character = originalPets[active as keyof typeof originalPets];
  const friend = enabled
    ? (state.friends[active] ?? { xp: 0, meals: 0 })
    : {
        xp:
          fedInPreview === active
            ? treats.icecream.growth + Number(pet.favorite === "icecream")
            : 0,
        meals: Number(fedInPreview === active),
      };
  const portions = (id: TreatId) =>
    enabled
      ? (state.pantry[id] ?? 0)
      : Number(id === "icecream" && !fedInPreview);
  const level = stageFor(friend.xp);
  const next = stages[level + 1];
  const current = stages[level];
  const growth = next
    ? ((friend.xp - current.at) / (next.at - current.at)) * 100
    : 100;
  const placed = placedDecorations(state);
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("bag");
  const [speech, setSpeech] = useState(pet.line as string);
  const [audioMode, setAudioMode] = useState(false);
  const [media, setMedia] = useState(false);
  const [availableClips, setAvailableClips] = useState<string[]>([]);
  const localLines = voiceLines[active]?.filter(({ file }) =>
    availableClips.includes(file),
  );
  const [audioStatus, setAudioStatus] = useState("");
  const [showTray, setShowTray] = useState(false);
  const [selectedFood, setSelectedFood] = useState<TreatId | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [stars, setStars] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [effect, setEffect] = useState({ animation: "", text: "", step: 0 });
  const audio = useRef<HTMLAudioElement>(null);
  const touch = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLElement>(null);
  const pantry = useRef<HTMLElement>(null);
  const talkCount = useRef(0);
  const voiceIndex = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const starButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(localMedia + "index.json", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (result?.available && !controller.signal.aborted) {
          setMedia(true);
          setAudioMode(true);
          if (Array.isArray(result.clips)) setAvailableClips(result.clips);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    setSpeech(pet.line);
    setSelectedFood(null);
    setPlaying(false);
    setAudioStatus("");
    talkCount.current = 0;
    voiceIndex.current = 0;
    audio.current?.pause();
  }, [active, pet.line]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function animate(animation: string, text: string) {
    clearTimeout(timer.current);
    const step = (performance.now() * 1000) | 0;
    touch.current?.getAnimations().forEach((item) => {
      item.currentTime = 0;
    });
    setEffect({ animation, text, step });
    timer.current = setTimeout(
      () => setEffect({ animation: "", text: "", step }),
      1800,
    );
  }

  function speak() {
    const lines = media ? localLines : voiceLines[active];
    if (!lines?.length) {
      setSpeech(pet.line);
      return;
    }
    const line = lines[voiceIndex.current++ % lines.length];
    setSpeech(line.text);
    if (!audioMode || !media || !audio.current) return;
    const player = audio.current;
    player.src = localMedia + line.file;
    player.volume = 0.65;
    void player.play().catch(() => {
      if (
        !player.paused ||
        player.getAttribute("src") !== localMedia + line.file
      )
        return;
      setAudioStatus("声音暂时播不出来，可以再点小喇叭。");
    });
  }

  async function feed(id: TreatId, purchase = false) {
    if (
      busy ||
      (purchase ? !enabled || state.balance < treats[id].price : !portions(id))
    )
      return;
    if (
      enabled &&
      !(await manage?.({
        kind: purchase ? "buy-and-feed" : "feed",
        petId: active,
        treatId: id,
      }))
    )
      return;
    if (!enabled) setFedInPreview(active);
    setSelectedFood(null);
    const favorite = id === pet.favorite;
    setSpeech(
      favorite
        ? `你还记得我最爱${treats[id].name}，谢谢你呀！`
        : `啊呜，${treats[id].name}吃完啦！`,
    );
    animate("munch", "成长 +" + (treats[id].growth + Number(favorite)));
  }

  function pat() {
    if (selectedFood) {
      void feed(selectedFood);
      return;
    }
    animate("squish", "♡");
    if (talkCount.current++ % 2 === 0) speak();
    else
      setSpeech(`今天想吃${treats[pet.favorite].name}，也想听听你的新发现咩。`);
  }

  function startPlay() {
    setSelectedFood(null);
    setStars(0);
    setPlaying(true);
    setSpeech("帮我接住 5 颗星星，一起拼出友谊星座！");
    requestAnimationFrame(() =>
      starButton.current?.focus({ preventScroll: true }),
    );
  }

  function catchStar() {
    if (stars < 4) {
      setStars(stars + 1);
      animate("hop", "✦");
      return;
    }
    setStars(5);
    setPlaying(false);
    setSpeech("五颗星星都接住啦！我们的友谊星座点亮了咩。");
    animate("twirl", "星座点亮！");
    requestAnimationFrame(() => touch.current?.focus({ preventScroll: true }));
  }

  function openTab(id: (typeof tabs)[number]["id"]) {
    setTab(id);
    pantry.current?.scrollIntoView({ block: "nearest" });
  }

  function dropFood(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes(foodMime)) return;
    event.preventDefault();
    setDragOver(false);
    const id = event.dataTransfer.getData(foodMime) as TreatId;
    if (Object.hasOwn(treats, id)) void feed(id);
  }

  function chooseFood(id: TreatId) {
    setSelectedFood(id);
    setSpeech(`拿到${treats[id].name}啦，点我一下就能一起吃！`);
    stage.current?.scrollIntoView({ block: "nearest" });
    touch.current?.focus({ preventScroll: true });
  }

  function dragFood(event: React.DragEvent, id: TreatId) {
    event.dataTransfer.setData(foodMime, id);
    event.dataTransfer.effectAllowed = "move";
    setSelectedFood(id);
  }

  return (
    <div className="companion-page" data-growth-page>
      <header className="companion-heading">
        <div>
          <h1>
            {active === "dongdong"
              ? "今天，也有小羊陪你。"
              : "今天，也有伙伴陪你。"}
          </h1>
          <p>一点新发现，一点小成长。来窗边坐一会儿吧。</p>
        </div>
        <div className="pet-header-tools">
          {enabled && (
            <button
              type="button"
              className="pet-header-wallet"
              aria-label={state.balance + " 学习积分，查看积分明细"}
              onClick={() => {
                openTab("memories");
                requestAnimationFrame(() => {
                  const details =
                    pantry.current?.querySelector<HTMLDetailsElement>(
                      ".pet-points-ledger",
                    );
                  if (!details) return;
                  details.open = true;
                  details
                    .querySelector("summary")
                    ?.focus({ preventScroll: true });
                  details.scrollIntoView({ block: "nearest" });
                });
              }}
            >
              <Coins size={17} aria-hidden="true" />
              <b data-growth-balance>{state.balance}</b> 学习积分
            </button>
          )}
          <button
            className="pet-sound-button"
            aria-pressed={audioMode}
            disabled={!media}
            title={media ? undefined : "这台设备还没有安装角色原声"}
            onClick={() => {
              audio.current?.pause();
              setAudioMode(!audioMode);
              setAudioStatus("");
            }}
            aria-label={audioMode ? "关闭宠物声音" : "开启宠物声音"}
          >
            {audioMode ? <Volume2 size={19} /> : <VolumeX size={19} />}
            <span>{audioMode ? "声音开着" : "安静陪伴"}</span>
          </button>
        </div>
      </header>
      <section ref={stage} className="companion-home" aria-label="宠物互动小屋">
        <div
          className={`companion-stage scene-${scene} ${dragOver ? "food-hover" : ""}`}
          onDragOver={(event) => {
            if (!busy && event.dataTransfer.types.includes(foodMime)) {
              event.preventDefault();
              setDragOver(true);
            }
          }}
          onDragLeave={(event) => {
            if (
              !event.currentTarget.contains(event.relatedTarget as Node | null)
            )
              setDragOver(false);
          }}
          onDrop={dropFood}
        >
          <div className="scene-title">
            <span>
              <Leaf size={14} />
              {scenes[scene].name}
            </span>
            <small>
              {selectedFood
                ? "把食物拖给伙伴，或直接点它"
                : playing
                  ? "我们来接星星！"
                  : "点点伙伴，听它说话"}
            </small>
          </div>
          <div className="cottage-window" aria-hidden="true">
            <div className="cottage-sun" />
            <div className="cottage-hill hill-one" />
            <div className="cottage-hill hill-two" />
            <i />
            <b />
          </div>
          <div className="scene-floor" aria-hidden="true" />
          <div
            className={`companion-rug ${placed.includes("cushion") ? "cloud-rug" : ""}`}
            aria-hidden="true"
          />
          {placed.includes("flowers") &&
            (media ? (
              <img
                className="placed-flowers"
                src={localMedia + "flowers.png"}
                alt="雏菊花束"
              />
            ) : (
              <span
                className="placed-flowers placed-emoji"
                role="img"
                aria-label="雏菊花束"
              >
                🌼
              </span>
            ))}
          {placed.includes("plant") && (
            <span className="placed-plant" role="img" aria-label="窗边小盆栽">
              🌱
              <i />
            </span>
          )}
          {placed.includes("lantern") && (
            <span className="placed-lantern" role="img" aria-label="暖光小灯">
              ✦
            </span>
          )}
          {placed.includes("pinwheel") && (
            <button
              className="placed-pinwheel"
              aria-label="转转风车"
              onClick={(event) => {
                const button = event.currentTarget;
                const span = button.firstElementChild;
                if (!button.classList.contains("spinning"))
                  button.classList.add("spinning");
                else
                  span
                    ?.getAnimations()
                    .forEach((animation) => animation.play());
              }}
            >
              <span>✣</span>
              <i />
            </button>
          )}
          <div className="companion-bubble">
            <MessageCircle size={16} aria-hidden="true" />
            <p role="status" aria-live="polite">
              {speech}
            </p>
            {!!localLines?.length && (
              <button
                type="button"
                aria-label="播放角色原声"
                disabled={!audioMode}
                onClick={speak}
              >
                <Volume2 size={17} />
              </button>
            )}
          </div>
          <audio
            ref={audio}
            preload="none"
            onPlaying={() => setAudioStatus("原声播放中")}
            onEnded={() => setAudioStatus("")}
            onError={() => setAudioStatus("声音暂时播不出来，可以再点小喇叭。")}
          />
          <div className="companion-body" data-level={level}>
            <button
              ref={touch}
              type="button"
              className={`companion-touch ${effect.animation}`}
              disabled={busy || playing}
              aria-label={
                selectedFood
                  ? `喂给${pet.name}${treats[selectedFood].name}`
                  : `摸摸${pet.name}`
              }
              onClick={pat}
              onPointerMove={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                event.currentTarget.style.setProperty(
                  "--pet-tilt",
                  ((event.clientX - box.left) / box.width - 0.5) * 6 + "deg",
                );
              }}
              onPointerLeave={(event) =>
                event.currentTarget.style.removeProperty("--pet-tilt")
              }
            >
              <Portrait pet={active} large media={media} />
              {placed.includes("scarf") && (
                <span className="companion-scarf" aria-hidden="true">
                  🧣
                </span>
              )}
            </button>
            {effect.text && (
              <span
                key={effect.step}
                className="pet-feedback"
                aria-hidden="true"
              >
                {effect.text}
              </span>
            )}
            {selectedFood && (
              <div className="food-in-hand">
                <span>
                  <Snack id={selectedFood} media={media} />
                </span>
                <button
                  aria-label="放回食物"
                  onClick={() => setSelectedFood(null)}
                >
                  <X size={13} />
                </button>
              </div>
            )}
          </div>
          {playing && (
            <>
              <button
                ref={starButton}
                className="catch-star"
                aria-label={`接住第 ${stars + 1} 颗星星`}
                data-star={stars}
                onClick={catchStar}
              >
                ✦
              </button>
              <div className="star-game-progress">
                {Array.from({ length: 5 }, (_, index) => (
                  <Star
                    key={index}
                    size={18}
                    aria-hidden="true"
                    fill={index < stars ? "currentColor" : "none"}
                  />
                ))}
                <button
                  onClick={() => {
                    setPlaying(false);
                    setSpeech("星星等会儿再接，我们随时可以再玩咩。");
                  }}
                >
                  稍后再玩
                </button>
              </div>
            </>
          )}
          <div className="scene-caption">
            {audioStatus || `${pet.name}正在陪伴 · ${current.label}`}
          </div>
        </div>
        <aside className="companion-details">
          <div className="pet-name-row">
            <div>
              {character && <p className="eyebrow">{character.title}</p>}
              <h2>{pet.name}</h2>
            </div>
            <span className="friend-level">Lv.{level + 1}</span>
          </div>
          {character && <p className="pet-personality">{character.note}</p>}
          <div className="friend-stats">
            <span>
              <Sparkles size={17} />
              <b>{friend.xp}</b> 成长
            </span>
            <span>
              <Gift size={17} />
              一起吃过 <b>{friend.meals}</b> 份点心
            </span>
          </div>
          <div className="friend-growth">
            <div>
              <b>{current.label}</b>
              <span>{next ? `${friend.xp} / ${next.at}` : "最高阶段"}</span>
            </div>
            <progress value={growth} max={100} aria-label="伙伴成长" />
            <p>
              {next
                ? `再长大 ${next.at - friend.xp} 点，就到「${next.label}」。`
                : "我们的成长故事，还会继续写下去。"}
            </p>
          </div>
          <div className="pet-action-grid">
            <button disabled={busy || playing} onClick={pat}>
              <Heart />
              <span>{selectedFood ? "分享美食" : "摸摸脑袋"}</span>
            </button>
            <button
              aria-expanded={showTray}
              aria-controls="pet-feeding-tray"
              onClick={() => {
                setSpeech(
                  `我最喜欢${treats[pet.favorite].name}，你想喂我什么呀？`,
                );
                setShowTray(!showTray);
              }}
            >
              <span className="action-emoji" aria-hidden="true">
                🍦
              </span>
              <span>喂点好吃的</span>
            </button>
            <button disabled={playing || busy} onClick={startPlay}>
              <Star />
              <span>一起接星星</span>
            </button>
          </div>
          <div
            id="pet-feeding-tray"
            className="pet-feeding-tray"
            hidden={!showTray}
          >
            {foodIds.some((id) => portions(id) > 0) ? (
              <>
                <p>挑一份零食，拖给伙伴或点击喂食。</p>
                <div>
                  {foodIds
                    .filter((id) => portions(id) > 0)
                    .map((id) => (
                      <button
                        key={id}
                        draggable={!busy}
                        disabled={busy}
                        aria-label={`拿起${treats[id].name}，背包有 ${portions(id)} 份`}
                        onDragStart={(event) => dragFood(event, id)}
                        onDragEnd={() => setDragOver(false)}
                        onClick={() => chooseFood(id)}
                      >
                        <span aria-hidden="true">
                          <Snack id={id} media={media} />
                        </span>
                        {treats[id].name} ×{portions(id)}
                      </button>
                    ))}
                </div>
              </>
            ) : (
              <p>背包空了，去零食背包看看吧。</p>
            )}
            <button
              type="button"
              className="see-pantry"
              onClick={() => openTab("bag")}
            >
              打开零食背包 <ArrowRight size={14} />
            </button>
          </div>
          <div className="pet-care-note">
            <Leaf size={14} />
            <p>
              每天来不来，成长都会保留。
              <br />
              学来的积分可以换零食、布置小屋。
            </p>
          </div>
        </aside>
      </section>
      {message && (
        <p className="pet-command-status" role="status">
          {message}
        </p>
      )}
      {retry && (
        <button
          className="pet-safe-retry"
          type="button"
          disabled={busy}
          onClick={retry}
        >
          重试上一次操作
        </button>
      )}
      {!enabled && (
        <div className="pet-preview-note">
          <span>
            可以听对话、接星星，也可以喂一份体验冰淇淋。家长开启统一积分后，就能保存领养、喂养和小屋。
          </span>
          {familyAvailable && (
            <a href="/parent">
              家长查看 <ArrowRight size={15} />
            </a>
          )}
        </div>
      )}
      {state.bank || bankDemo ? (
        <section className="pet-promises" id="garden-rules">
          <h2>积分来自成长银行</h2>
          <p>
            家庭任务由家长确认，学习证据不再额外自动计分。伙伴与商城使用同一余额。
          </p>
          <a href="#growth-bank">返回成长银行</a>
        </section>
      ) : (
        <section className="pet-promises" id="garden-rules">
          <div className="pet-section-title">
            <div>
              <h2>今天的小约定</h2>
              <p>做一点喜欢的事，再回来陪陪伙伴。</p>
            </div>
            <span>
              {enabled
                ? `今天已得 ${view.earnedToday} / ${dailyLimit} 分`
                : `每天最多 ${dailyLimit} 分`}
            </span>
          </div>
          <div className="promise-grid">
            {(Object.keys(routes) as GrowthSource[]).map((id) => (
              <article key={id}>
                <span className="promise-icon" aria-hidden="true">
                  {routes[id].icon}
                </span>
                <div>
                  <h3>{sources[id]}</h3>
                  <p>{routes[id].description}</p>
                  <small>+{rewardValues[id]} 积分</small>
                </div>
                <a href={routes[id].href} aria-label={`去${sources[id]}`}>
                  去发现 <ArrowRight size={14} />
                </a>
              </article>
            ))}
          </div>
        </section>
      )}
      <section ref={pantry} className="pet-inventory" id="garden-friends">
        <div className="companion-tabs">
          <div
            role="tablist"
            aria-label="小屋功能"
            onKeyDown={(event) => {
              const index = tabs.findIndex((item) => item.id === tab);
              const nextIndex =
                event.key === "ArrowRight"
                  ? (index + 1) % tabs.length
                  : event.key === "ArrowLeft"
                    ? (index + tabs.length - 1) % tabs.length
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? tabs.length - 1
                        : -1;
              if (nextIndex < 0) return;
              event.preventDefault();
              setTab(tabs[nextIndex].id);
              event.currentTarget
                .querySelectorAll("button")
                [nextIndex]?.focus();
            }}
          >
            {tabs.map(({ id, title, icon: Icon }) => (
              <button
                type="button"
                key={id}
                id={`pet-tab-${id}`}
                role="tab"
                className={tab === id ? "active" : ""}
                aria-selected={tab === id}
                aria-controls="pet-panel"
                tabIndex={tab === id ? 0 : -1}
                onClick={() => setTab(id)}
              >
                <Icon size={17} />
                {title}
              </button>
            ))}
          </div>
          <span className="pet-wallet">
            ✦{" "}
            {enabled ? (
              <>
                <b>{state.balance}</b> 学习积分
              </>
            ) : (
              "体验小屋"
            )}
          </span>
        </div>
        <div
          role="tabpanel"
          id="pet-panel"
          aria-labelledby={`pet-tab-${tab}`}
          tabIndex={0}
        >
          {tab === "bag" && (
            <>
              <p className="backpack-intro">
                挑一份零食，再点伙伴喂给它。也可以直接拖过去。
              </p>
              <div className="snack-grid">
                {foodIds.map((id) => {
                  const item = treats[id];
                  const count = portions(id);
                  return (
                    <article
                      key={id}
                      className={selectedFood === id ? "selected" : ""}
                    >
                      <button
                        className="snack-pick"
                        aria-label={`拿起${item.name}，背包有 ${count} 份`}
                        disabled={busy || !count}
                        draggable={!busy && count > 0}
                        onDragStart={(event) => dragFood(event, id)}
                        onDragEnd={() => setDragOver(false)}
                        onClick={() => chooseFood(id)}
                      >
                        <span className="snack-art">
                          <Snack id={id} media={media} />
                        </span>
                        <span className="snack-quantity">×{count}</span>
                      </button>
                      <h3>
                        {item.name}{" "}
                        {pet.favorite === id && <small>最爱 ♡</small>}
                      </h3>
                      <p>成长 +{item.growth + Number(pet.favorite === id)}</p>
                      <div className="snack-buttons">
                        <button
                          disabled={busy || !count}
                          onClick={() => void feed(id)}
                        >
                          喂一份
                        </button>
                        <button
                          disabled={
                            !enabled || busy || state.balance < item.price
                          }
                          onClick={() =>
                            void manage?.({ kind: "buy", treatId: id })
                          }
                        >
                          {item.price} 积分兑换
                        </button>
                        {enabled && (
                          <button
                            className="snack-quick-feed"
                            type="button"
                            aria-label={
                              item.price + " 积分兑换并喂" + item.name
                            }
                            disabled={busy || state.balance < item.price}
                            onClick={() => void feed(id, true)}
                          >
                            {item.price} 分直接喂
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
          {tab === "friends" && (
            <>
              <div className="real-friends">
                {eggyIds.map((id) => {
                  const item = pets[id];
                  const fixed = originalPets[id];
                  const owned = !!state.friends[id];
                  return (
                    <article
                      key={id}
                      className={active === id ? "selected" : ""}
                      data-character={id}
                    >
                      <div className="friend-card-art">
                        <span className="friend-card-title">{fixed.title}</span>
                        <Portrait pet={id} media={media} />
                      </div>
                      <div className="friend-card-info">
                        <h3>{item.name}</h3>
                        <p>{fixed.note}</p>
                        <small>最爱 {treats[item.favorite].name}</small>
                        {enabled ? (
                          <button
                            disabled={
                              busy ||
                              active === id ||
                              (!owned && state.balance < item.price)
                            }
                            onClick={() =>
                              void manage?.({
                                kind: owned ? "select" : "adopt",
                                petId: id,
                              })
                            }
                          >
                            {active === id ? (
                              <>
                                <Check size={15} /> 正在陪你
                              </>
                            ) : owned ? (
                              "邀请它来陪伴"
                            ) : item.price ? (
                              `✦ ${item.price} 积分邀请`
                            ) : (
                              "免费邀请"
                            )}
                          </button>
                        ) : (
                          <button
                            aria-pressed={active === id}
                            onClick={() => setPreviewPet(id)}
                          >
                            看看{item.name}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              <details className="legacy-toggle">
                <summary>原有伙伴收藏</summary>
                <div className="legacy-friends">
                  {legacyIds.map((id) => (
                    <button
                      key={id}
                      aria-pressed={active === id}
                      disabled={
                        busy ||
                        (enabled &&
                          (active === id ||
                            (!state.friends[id] &&
                              state.balance < pets[id].price)))
                      }
                      onClick={() =>
                        enabled
                          ? void manage?.({
                              kind: state.friends[id] ? "select" : "adopt",
                              petId: id,
                            })
                          : setPreviewPet(id)
                      }
                    >
                      <Portrait pet={id} media={media} />
                      {pets[id].name}
                      {enabled && !state.friends[id] && (
                        <small>
                          {pets[id].price
                            ? pets[id].price + " 积分邀请"
                            : "免费邀请"}
                        </small>
                      )}
                    </button>
                  ))}
                </div>
              </details>
            </>
          )}
          {tab === "home" && (
            <>
              <div className="scene-picker">
                {sceneIds.map((id) => {
                  const Icon = id === "starlight" ? Moon : Sun;
                  const unlocked = sceneUnlocked(state, id);
                  return (
                    <button
                      key={id}
                      className={scene === id ? "selected" : ""}
                      aria-pressed={scene === id}
                      disabled={
                        busy || (enabled && (!unlocked || scene === id))
                      }
                      onClick={() =>
                        enabled
                          ? void manage?.({ kind: "scene", sceneId: id })
                          : setPreviewScene(id)
                      }
                    >
                      <Icon size={19} />
                      <b>{scenes[id].name}</b>
                      <small>
                        {scene === id
                          ? "正在这里"
                          : enabled && !unlocked
                            ? `任一伙伴 ${scenes[id].xp} 成长开启`
                            : "换个风景"}
                      </small>
                    </button>
                  );
                })}
              </div>
              <div className="decor-grid">
                {furnishingIds.map((id) => {
                  const item = decorations[id];
                  const owned = state.furnishings.includes(id);
                  return (
                    <article key={id}>
                      <span className="decor-art" aria-hidden="true">
                        {id === "flowers" && media ? (
                          <img src={localMedia + "flowers.png"} alt="" />
                        ) : (
                          item.icon
                        )}
                      </span>
                      <div>
                        <h3>{item.name}</h3>
                      </div>
                      <button
                        disabled={
                          !enabled ||
                          busy ||
                          (!owned && state.balance < item.price)
                        }
                        onClick={() =>
                          void manage?.({
                            kind: "decorate",
                            decorationId: id,
                            placed: !placed.includes(id),
                          })
                        }
                      >
                        {placed.includes(id)
                          ? "收起来"
                          : owned
                            ? "摆出来"
                            : item.price + " 积分"}
                      </button>
                    </article>
                  );
                })}
              </div>
            </>
          )}
          {tab === "memories" && (
            <div className="pet-memory-book">
              <h2>我们的回忆</h2>
              {ledger}
              {enabled && view.entries.length ? (
                <ul>
                  {view.entries.map((entry) => (
                    <li key={entry.id}>
                      <time dateTime={entry.at}>
                        {date.format(new Date(entry.at))}
                      </time>
                      <span>
                        {entry.source ? sources[entry.source] + " · " : ""}
                        {entry.label}
                      </span>
                      {entry.delta !== 0 && (
                        <strong>
                          {entry.delta > 0 ? "+" : ""}
                          {entry.delta} 分
                        </strong>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>第一份成长回忆，会在这里留下来。</p>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
