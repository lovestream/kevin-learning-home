import { z } from "../validation.ts";

const sessionSchema = z.object({
  csrf: z.string(),
  learners: z.array(z.object({ id: z.string() })).min(1),
});
type MathState = { sourceRevision: number; sessions: unknown[] };
type HttpError = Error & { status?: number; code?: string };

export async function connectFamilyMath() {
  const config = await fetch("/preview-api/v1/family-mode", {
    cache: "no-store",
  });
  if (!config.ok || !(await config.json()).family) return null;
  const access = await fetch("/private-api/v1/access/child", {
    cache: "no-store",
  });
  if (access.status === 401 || access.status === 403) return null;
  if (!access.ok) throw Error("暂时无法确认家庭档案，请刷新重试。");
  const auth = sessionSchema.parse(await access.json());
  const url = "/private-api/v1/learners/" + auth.learners[0].id + "/math/";
  async function request(endpoint: string, body?: object) {
    const response = await fetch(url + endpoint, {
      cache: "no-store",
      ...(body
        ? {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-csrf-token": auth.csrf,
            },
            body: JSON.stringify(body),
          }
        : {}),
    });
    const json = await response.json();
    if (!response.ok) {
      const error: HttpError = Error(
        response.status === 409
          ? "家庭练习已在别处更新，请重试。"
          : "家庭练习暂时未保存，请重试。",
      );
      error.status = response.status;
      error.code = json.error;
      throw error;
    }
    return json;
  }
  let current = (await request("state")) as MathState;
  const pending = new Map<
    string,
    { requestId: string; expectedRevision: number }
  >();
  return {
    async event(channel: string, value: Record<string, unknown>) {
      const { eventId, ...input } = value;
      if (typeof eventId !== "string") throw Error("家庭练习命令缺少编号。");
      const envelope = pending.get(eventId) ?? {
        requestId: crypto.randomUUID(),
        expectedRevision: current.sourceRevision,
      };
      pending.set(eventId, envelope);
      try {
        const { sourceRevision, result, pointsEarned } = await request(
          "commands",
          {
            ...envelope,
            channel,
            input,
          },
        );
        pending.delete(eventId);
        current.sourceRevision = Math.max(
          current.sourceRevision,
          sourceRevision,
        );
        return { ...result, pointsEarned };
      } catch (error) {
        const { status } = error as HttpError;
        if (status && status >= 400 && status < 500 && status !== 408)
          pending.delete(eventId);
        throw error;
      }
    },
    async read() {
      current = (await request("state")) as MathState;
      return current;
    },
  };
}
