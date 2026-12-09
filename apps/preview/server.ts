import { worldPath } from "../../packages/world/rules.ts";
// Standalone content-only process. No production server, identity, math service or SQLite imports.
import http from "node:http";
import {
  loadEnglish,
  type EnglishContent,
} from "../../packages/english/content.ts";
import { EnglishTraining } from "../../packages/english/training.ts";
import { loadReading } from "./reading/service.ts";
import { PageTraining } from "./training.ts";
import {
  loadLibrary,
  legacyExample,
  gradeLibrary,
  gradeDetective,
} from "./library/service.ts";
import { loadPractice, gradePractice } from "./practice/service.ts";
import { readFileSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadContent, hash } from "./content.ts";
import { runtimeBoundary, type PreviewRuntime } from "./runtime.ts";
import {
  audioRange,
  loadLocalPetMedia,
  mediaPath,
} from "../../packages/growth/media.ts";
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const mimes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webp": "image/webp",
  ".svg": "image/svg+xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};
export async function startPreview({
  root = ROOT,
  port = 4179,
  enabled = false,
  englishContent,
  localPetMedia = false,
  ...runtime
}: {
  root?: string;
  port?: number;
  enabled?: boolean;
  englishContent?: EnglishContent;
  localPetMedia?: boolean;
} & PreviewRuntime = {}) {
  if (!enabled) throw Error("EXPLICIT_CONTENT_PREVIEW_ENABLE_REQUIRED");
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw Error("INVALID_PREVIEW_PORT");
  const boundary = runtimeBoundary(runtime);
  const petMedia =
    localPetMedia && !boundary.origin
      ? loadLocalPetMedia(root)
      : new Map<string, Buffer>();
  const { catalog, lessons, learningMap } = loadContent(root),
    dist = join(root, "apps/preview/dist");
  const seal = JSON.parse(readFileSync(join(dist, "seal.json"), "utf8")) as {
    schemaVersion: number;
    trainingSources: Record<string, string>;
    readingSha256: string;
    buildSha: string;
    worldInputsSha256?: string;
    catalogSha256: string;
    files: Record<string, string>;
    practiceBankSha256: string;
    practicePublicSha256: string;
    libraryBankSha256: string;
    libraryPublicSha256: string;
  };
  if (
    seal.schemaVersion !== 1 ||
    !/^[a-f0-9]{40}$/.test(seal.buildSha) ||
    seal.catalogSha256 !==
      hash(readFileSync(join(root, "apps/preview/content/catalog.json")))
  )
    throw Error("CATALOG_SEAL_MISMATCH");
  const assets = new Map<string, Buffer>();
  for (const [name, expected] of Object.entries(seal.files)) {
    if (
      !/^\/(?:index\.html|english\/index\.html|THIRD-PARTY-NOTICES\.txt|assets\/[A-Za-z0-9._-]+|\.vite\/manifest\.json|math-paper-folding\/template-[A-Za-z0-9.-]+\.svg)$/.test(
        name,
      )
    )
      throw Error("UNREVIEWED_BUILD_RESOURCE");
    const data = readFileSync(join(dist, name));
    if (hash(data) !== expected) throw Error("BUILD_RESOURCE_INTEGRITY_FAILED");
    assets.set(name, data);
  }
  if (!assets.has("/index.html")) throw Error("PREVIEW_ENTRY_MISSING");
  const practice = loadPractice(root);
  if (
    practice.bankSha256 !== seal.practiceBankSha256 ||
    practice.publicSha256 !== seal.practicePublicSha256
  )
    throw Error("PRACTICE_SEAL_MISMATCH");
  const library = loadLibrary(root, practice, catalog);
  if (
    library.bankSha256 !== seal.libraryBankSha256 ||
    library.publicSha256 !== seal.libraryPublicSha256
  )
    throw Error("LIBRARY_SEAL_MISMATCH");
  if (!seal.trainingSources || Object.keys(seal.trainingSources).length < 10)
    throw Error("TRAINING_SEAL_MISSING");
  for (const [path, expected] of Object.entries(seal.trainingSources)) {
    if (
      !/^packages\/math-training\/source\/[A-Za-z0-9/._-]+$/.test(path) ||
      path.includes("..") ||
      hash(readFileSync(join(root, path))) !== expected
    )
      throw Error("TRAINING_SOURCE_INTEGRITY_FAILED");
  }
  const reading = loadReading(root);
  if (reading.sha256 !== seal.readingSha256)
    throw Error("READING_SEAL_MISMATCH");
  const training = new PageTraining();
  const english = englishContent ?? loadEnglish(root),
    englishTraining = english ? new EnglishTraining(english) : null;
  const server = http.createServer((req, res) => {
    const address = server.address();
    if (!address || typeof address === "string") {
      res.writeHead(503).end();
      return;
    }
    const host = req.headers.host,
      allowed = boundary.origin
        ? [boundary.origin.host]
        : [`127.0.0.1:${address.port}`, `localhost:${address.port}`],
      origin = req.headers.origin;
    const headers = {
      "Cache-Control": "no-store",
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    };
    function send(
      status: number,
      data: string | Buffer,
      type = "application/json; charset=utf-8",
    ) {
      res.writeHead(status, {
        ...headers,
        "Content-Type": type,
        ...(req.url?.split("?")[0] === "/subjects/english"
          ? {
              "Content-Security-Policy": CSP.replace(
                "img-src 'self'",
                "img-src 'self' blob:",
              ),
            }
          : {}),
        "Content-Length": Buffer.byteLength(data),
      });
      res.end(req.method === "HEAD" ? undefined : data);
    }
    if (
      !boundary.allowPeer(req.socket.remoteAddress ?? "") ||
      !host ||
      !allowed.includes(host) ||
      (origin !== undefined &&
        origin !== (boundary.origin?.origin ?? "http://" + host))
    ) {
      send(403, '{"error":"PREVIEW_ORIGIN_DENIED"}');
      return;
    }
    if (
      req.method === "POST" &&
      [
        "/preview-api/v1/english/training",
        "/preview-api/v1/practice/grade",
        "/preview-api/v1/library/grade",
        "/preview-api/v1/library/teaching-example",
        "/preview-api/v1/detective/grade",
        "/preview-api/v1/reading/checkpoint",
        ...[
          "start",
          "event",
          "data",
          "release",
          "study-event",
          "study-data",
        ].map((x) => "/preview-api/v1/training/" + x),
      ].includes(req.url ?? "")
    ) {
      // Bounded authored math calculations and page-only training. No production writes.
      if (
        req.headers["content-type"] !== "application/json" ||
        req.headers["content-encoding"] ||
        (req.headers["sec-fetch-site"] &&
          !["same-origin", "none"].includes(req.headers["sec-fetch-site"]))
      ) {
        send(415, '{"error":"JSON_SAME_ORIGIN_REQUIRED"}');
        req.resume();
        return;
      }
      const bodyLimit =
        req.url === "/preview-api/v1/training/study-event" ? 65536 : 16384;
      if (Number(req.headers["content-length"] ?? 0) > bodyLimit) {
        send(413, '{"error":"BODY_TOO_LARGE"}');
        req.resume();
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0,
        done = false;
      req.setTimeout(5000, () => {
        if (!done) {
          done = true;
          send(408, '{"error":"REQUEST_TIMEOUT"}');
          req.destroy();
        }
      });
      req.on("data", (b: Buffer) => {
        if (done) return;
        size += b.length;
        if (size > bodyLimit) {
          done = true;
          send(413, '{"error":"BODY_TOO_LARGE"}');
          chunks.length = 0;
        } else chunks.push(b);
      });
      req.on("end", () => {
        if (done) return;
        done = true;
        try {
          send(
            200,
            JSON.stringify(
              req.url === "/preview-api/v1/english/training"
                ? englishTraining
                  ? englishTraining.act(
                      JSON.parse(Buffer.concat(chunks).toString("utf8")),
                    )
                  : (() => {
                      throw Error("家庭英语内容包尚未装载。");
                    })()
                : req.url === "/preview-api/v1/library/teaching-example"
                  ? legacyExample(
                      library,
                      JSON.parse(Buffer.concat(chunks).toString("utf8")),
                    )
                  : req.url === "/preview-api/v1/reading/checkpoint"
                    ? reading.grade(
                        JSON.parse(Buffer.concat(chunks).toString("utf8")),
                      )
                    : req.url?.startsWith("/preview-api/v1/training/")
                      ? training.dispatch(
                          req.url.slice("/preview-api/v1/training/".length),
                          JSON.parse(Buffer.concat(chunks).toString("utf8")),
                        )
                      : req.url === "/preview-api/v1/library/grade"
                        ? gradeLibrary(
                            library,
                            JSON.parse(Buffer.concat(chunks).toString("utf8")),
                          )
                        : req.url === "/preview-api/v1/detective/grade"
                          ? gradeDetective(
                              library,
                              JSON.parse(
                                Buffer.concat(chunks).toString("utf8"),
                              ),
                            )
                          : gradePractice(
                              practice,
                              JSON.parse(
                                Buffer.concat(chunks).toString("utf8"),
                              ),
                            ),
            ),
          );
        } catch (e) {
          const status = (e as { status?: number }).status;
          send(
            status && [400, 403, 404, 409, 410, 503].includes(status)
              ? status
              : 400,
            JSON.stringify({
              error: "INVALID_PRACTICE_SUBMISSION",
              message:
                e instanceof Error && e.name !== "ZodError"
                  ? e.message
                  : "提交格式无效。",
            }),
          );
        }
      });
      req.on("error", () => {
        done = true;
        chunks.length = 0;
      });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      send(405, '{"error":"CONTENT_ONLY_NO_WRITES"}');
      return;
    }
    let pathname: string;
    try {
      pathname = new URL(req.url ?? "/", "http://" + host).pathname;
    } catch {
      send(400, '{"error":"INVALID_PATH"}');
      return;
    }
    if (pathname.startsWith(mediaPath)) {
      const name = pathname.slice(mediaPath.length);
      if (name === "index.json") {
        send(
          200,
          JSON.stringify({
            available: petMedia.size > 0,
            ...(petMedia.size
              ? {
                  clips: [...petMedia.keys()].filter((file) =>
                    file.endsWith(".mp3"),
                  ),
                }
              : {}),
          }),
        );
        return;
      }
      const bytes = petMedia.get(name);
      if (!bytes) {
        send(404, '{"error":"PET_MEDIA_NOT_AVAILABLE"}');
        return;
      }
      if (!name.endsWith(".mp3")) {
        send(200, bytes, "image/png");
        return;
      }
      const range = req.headers.range;
      const span = range ? audioRange(range, bytes.length) : undefined;
      const audioHeaders = {
        ...headers,
        "Content-Type": "audio/mpeg",
        "Accept-Ranges": "bytes",
      };
      if (range && !span) {
        res
          .writeHead(416, {
            ...audioHeaders,
            "Content-Range": "bytes */" + bytes.length,
          })
          .end();
        return;
      }
      const payload = span ? bytes.subarray(span.start, span.end + 1) : bytes;
      res
        .writeHead(span ? 206 : 200, {
          ...audioHeaders,
          "Content-Length": payload.length,
          ...(span && {
            "Content-Range": `bytes ${span.start}-${span.end}/${bytes.length}`,
          }),
        })
        .end(req.method === "HEAD" ? undefined : payload);
      return;
    }
    if (pathname.startsWith("/preview-api/v1/english/")) {
      if (!english) {
        send(
          503,
          JSON.stringify({
            error: "ENGLISH_SOURCE_NOT_INSTALLED",
            message: "家庭英语内容包尚未装载。",
          }),
        );
        return;
      }
      try {
        if (pathname === "/preview-api/v1/english/catalog") {
          send(200, JSON.stringify(english.catalog));
          return;
        }
        if (pathname === "/preview-api/v1/english/search") {
          const term = new URL(req.url!, "http://localhost").searchParams.get("q") ?? "";
          send(200, JSON.stringify(english.search(term)));
          return;
        }
        if (pathname === "/preview-api/v1/english/sprint") {
          send(
            200,
            JSON.stringify(
              english.sprint(
                new URL(req.url!, "http://localhost").searchParams.get(
                  "bank",
                ) || "",
              ),
            ),
          );
          return;
        }
        if (pathname.startsWith("/preview-api/v1/english/groups/")) {
          send(
            200,
            JSON.stringify(
              english.group(
                decodeURIComponent(
                  pathname.slice("/preview-api/v1/english/groups/".length),
                ),
              ),
            ),
          );
          return;
        }
        if (pathname.startsWith("/preview-api/v1/english/cards/")) {
          send(
            200,
            JSON.stringify(
              english.publicCard(
                decodeURIComponent(
                  pathname.slice("/preview-api/v1/english/cards/".length),
                ),
              ),
            ),
          );
          return;
        }
        const media = english.media(pathname);
        if (media) {
          send(200, media.bytes, media.type);
          return;
        }
        send(
          404,
          JSON.stringify({
            error: "ENGLISH_CONTENT_NOT_FOUND",
            message: "没有找到这份英语内容。",
          }),
        );
        return;
      } catch {
        send(
          404,
          JSON.stringify({
            error: "ENGLISH_CONTENT_NOT_FOUND",
            message: "英语内容校验未通过或不存在。",
          }),
        );
        return;
      }
    }
    if (pathname === "/subjects/english") {
      send(200, assets.get("/english/index.html")!, "text/html; charset=utf-8");
      return;
    }
    if (
      pathname === "/preview-api/v1/training/catalog" &&
      !new URL(req.url!, "http://" + host).search
    ) {
      send(200, JSON.stringify(training.catalog()));
      return;
    }
    if (
      pathname.startsWith("/preview-api/v1/reading/") &&
      !new URL(req.url!, "http://" + host).search
    ) {
      const a = reading.articles.get(
        pathname.slice("/preview-api/v1/reading/".length),
      );
      send(a ? 200 : 404, JSON.stringify(a ?? { error: "UNKNOWN_ARTICLE" }));
      return;
    }
    if (pathname === "/preview-api/v1/family-mode") {
      send(200, '{"family":false}');
      return;
    }
    if (pathname === "/health/ready") {
      send(
        200,
        '{"status":"content-only-ready","lessons":70,"database":false}',
      );
      return;
    }
    if (pathname === "/preview-api/v1/runtime") {
      send(
        200,
        JSON.stringify({
          buildSha: seal.buildSha,
          worldInputsSha256: seal.worldInputsSha256,
          catalogSha256: seal.catalogSha256,
          contentOnly: true,
          english: english
            ? {
                sourceSha: english.catalog.sourceSha,
                cards: english.bundle.cards.length,
                groups: english.bundle.groups.length,
                media: english.catalog.mediaCount,
                storage: "page-memory-only",
                publicationApproved: false,
              }
            : null,
          database: false,
          lessons: 70,
          practiceTasks: 849,
          practicePublicSha256: practice.publicSha256,
          libraryPublicSha256: library.publicSha256,
          training: training.catalog().counts,
          trainingCatalogSha256: hash(JSON.stringify(training.catalog())),
          fullArticles: 70,
          semanticModels: 54,
          adaptedMethodGuides: 22,
          readingSha256: reading.sha256,
          storage: "page-memory-only",
          library: {
            thinking: 17,
            legacy: 54,
            legacyQuestions: 432,
            detective: 14,
          },
        }),
      );
      return;
    }
    if (pathname === "/preview-api/v1/catalog") {
      send(200, JSON.stringify(catalog));
      return;
    }
    if (pathname === "/preview-api/v1/learning-map") {
      send(200, JSON.stringify(learningMap));
      return;
    }
    if (pathname === "/preview-api/v1/library/catalog") {
      send(200, JSON.stringify(library.catalog));
      return;
    }
    if (pathname.startsWith("/preview-api/v1/library/lessons/")) {
      const data = library.practice.lessons.get(
        pathname.slice("/preview-api/v1/library/lessons/".length),
      );
      if (!data) {
        send(404, '{"error":"UNKNOWN_LIBRARY_ENTRY"}');
        return;
      }
      send(200, JSON.stringify(data));
      return;
    }
    if (pathname.startsWith("/preview-api/v1/practice/lessons/")) {
      const id = pathname.slice("/preview-api/v1/practice/lessons/".length),
        lesson = practice.lessons.get(id);
      if (!lesson) {
        send(404, '{"error":"UNKNOWN_PRACTICE_LESSON"}');
        return;
      }
      send(200, JSON.stringify(lesson));
      return;
    }
    if (pathname.startsWith("/preview-api/v1/lessons/")) {
      let id: string;
      try {
        id = decodeURIComponent(
          pathname.slice("/preview-api/v1/lessons/".length),
        );
      } catch {
        send(400, '{"error":"INVALID_LESSON_ID"}');
        return;
      }
      const lesson = lessons.get(id);
      if (!lesson) {
        send(404, '{"error":"UNKNOWN_LESSON"}');
        return;
      }
      send(200, lesson.body);
      return;
    }
    if (pathname.startsWith("/lesson/") && lessons.has(pathname.slice(8))) {
      res
        .writeHead(308, {
          ...headers,
          Location: "/subjects/math/lessons/" + pathname.slice(8),
        })
        .end();
      return;
    }
    if (
      [
        "/explore",
        "/explore/questions",
        "/explore/projects",
        "/explore/creations",
        "/explore/archive",
      ].includes(pathname) ||
      pathname === "/" ||
      worldPath(pathname) ||
      pathname === "/growth" ||
      pathname === "/subjects/math" ||
      pathname === "/subjects/math/library" ||
      pathname === "/subjects/math/detective" ||
      pathname === "/math-paper-folding/print-templates.html" ||
      (pathname.startsWith("/subjects/math/lessons/") &&
        lessons.has(pathname.slice(23)))
    ) {
      send(200, assets.get("/index.html")!, "text/html; charset=utf-8");
      return;
    }
    const asset = assets.get(pathname);
    if (asset && pathname !== "/.vite/manifest.json") {
      send(200, asset, mimes[extname(pathname)] ?? "application/octet-stream");
      return;
    }
    send(404, '{"error":"CONTENT_ONLY_NOT_FOUND"}');
  });
  server.once("close", () => {
    training.clear();
    englishTraining?.clear();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, boundary.bind, () => resolve());
  });
  return server;
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const server = await startPreview({
    enabled: process.env.KLH_CONTENT_PREVIEW === "1",
    localPetMedia: true,
    port: Number(process.env.KLH_PREVIEW_PORT ?? 4179),
    runtime: process.env.KLH_PREVIEW_RUNTIME as PreviewRuntime["runtime"],
    bindAddress: process.env.KLH_PREVIEW_BIND,
    publicOrigin: process.env.KLH_PREVIEW_ORIGIN,
    peers: process.env.KLH_PREVIEW_PEERS?.split(","),
  });
  const addr = server.address();
  console.log(
    "数学内容体验：无账号、不保存；入口 " +
      (process.env.KLH_PREVIEW_ORIGIN ??
        (typeof addr === "object" && addr
          ? "http://127.0.0.1:" + addr.port + "/"
          : "")),
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => server.close());
}
