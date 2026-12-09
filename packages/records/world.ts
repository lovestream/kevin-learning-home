import { AppError } from "../contracts/index.ts";
import type { WorldCatalog } from "../world/catalog.ts";
import {
  worldCommand,
  type WorldAction,
  type WorldObservation,
} from "../world/record.ts";
import type { Lesson } from "../world/schema.ts";
import type { Principal } from "./contracts.ts";
import type { PrivateRecords } from "./service.ts";

function isApplicable(action: WorldAction, lesson: Lesson) {
  const model = lesson.interaction;
  switch (action.kind) {
    case "transfer-choice":
      return action.index < lesson.transfer.options.length;
    case "clue-opened":
      return model.engine === "information-detective";
    case "perspective":
      return (
        model.engine === "role-perspective" &&
        action.role < (model.scenes[action.scene]?.roles.length ?? 0)
      );
    case "activity-choice": {
      if (model.engine === "role-perspective") return false;
      if (model.engine === "social-simulation")
        return (
          action.index <
          (model.model.mode === "budget"
            ? model.model.items.length
            : model.model.outcomes.length)
        );
      return action.index < model.options.length;
    }
    case "reflection":
      return true;
  }
}

function describe(action: WorldAction, lesson: Lesson): string {
  const model = lesson.interaction;
  switch (action.kind) {
    case "transfer-choice":
      return "换个情境：" + lesson.transfer.options[action.index].label;
    case "perspective":
      return model.engine === "role-perspective"
        ? model.scenes[action.scene].title +
            " · " +
            model.scenes[action.scene].roles[action.role].name
        : "";
    case "clue-opened":
      return "打开了线索";
    case "reflection":
      return action.text;
    case "activity-choice": {
      if (model.engine === "role-perspective") return "";
      if (model.engine === "social-simulation")
        return model.model.mode === "budget"
          ? model.model.items[action.index].name
          : model.model.outcomes[action.index].name;
      return model.options[action.index].label;
    }
  }
}

export class PrivateWorld {
  constructor(privateRecords: PrivateRecords, catalog: WorldCatalog) {
    this.records = privateRecords;
    this.lessons = new Map(
      catalog.lessons.map((lesson) => [lesson.id, lesson]),
    );
  }
  private readonly records: PrivateRecords;
  private readonly lessons: Map<string, Lesson>;

  list(principal: Principal, learner: string): WorldObservation[] {
    this.records.access.authorize(principal, learner);
    return this.records.store.db
      .prepare(
        "SELECT fact FROM private_events WHERE learner_id=? AND module_id='world' ORDER BY rowid DESC LIMIT 100",
      )
      .all(learner)
      .map(({ fact }) => JSON.parse(String(fact)) as WorldObservation);
  }

  save(principal: Principal, learner: string, input: unknown) {
    this.records.access.authorize(principal, learner, "child");
    const parsed = worldCommand.safeParse(input);
    if (!parsed.success) throw new AppError("REQUEST_SCHEMA_INVALID", 422);
    const command = parsed.data;
    return this.records.receipt(
      learner,
      command.requestId,
      { module: "world", ...command },
      () => {
        const lesson = this.lessons.get(command.lessonId);
        if (!lesson || lesson.contentVersion !== command.contentVersion)
          throw new AppError("WORLD_LESSON_VERSION_UNAVAILABLE", 409);
        if (!command.actions.every((action) => isApplicable(action, lesson)))
          throw new AppError("WORLD_ACTION_INVALID", 422);
        const last = this.records.store.db
          .prepare(
            "SELECT fact FROM private_events WHERE learner_id=? AND module_id='world' AND entity_id=? ORDER BY source_revision DESC LIMIT 1",
          )
          .get(learner, command.attemptId);
        const previous = last
          ? (JSON.parse(String(last.fact)) as WorldObservation)
          : undefined;
        if (
          previous &&
          (previous.lessonId !== lesson.id ||
            previous.contentVersion !== lesson.contentVersion)
        )
          throw new AppError("WORLD_ATTEMPT_CONFLICT", 409);
        const revision = previous?.revision ?? 0;
        if (revision !== command.expectedRevision)
          throw new AppError("STALE_REVISION", 409, revision);
        const first = command.actions.find(
          (action) => action.kind === "activity-choice",
        );
        const transfer = command.actions.find(
          (action) => action.kind === "transfer-choice",
        );
        const observation: WorldObservation = {
          activityModule: "world",
          lessonId: lesson.id,
          contentVersion: lesson.contentVersion,
          conceptId: lesson.conceptId,
          engineVersion: lesson.engineVersion,
          lessonTitle: lesson.title,
          attemptId: command.attemptId,
          revision: revision + 1,
          at: new Date().toISOString(),
          actions: command.actions,
          descriptions: command.actions.map((action) =>
            describe(action, lesson),
          ),
          firstChoice: previous?.firstChoice ?? first?.index ?? null,
          firstTransferChoice:
            previous?.firstTransferChoice ?? transfer?.index ?? null,
        };
        this.records.fact(
          command.requestId,
          learner,
          "world",
          command.attemptId,
          observation.revision,
          { kind: "world.work_recorded", ...observation, coinsIssued: 0 },
          observation.at,
        );
        return observation;
      },
    );
  }
}
