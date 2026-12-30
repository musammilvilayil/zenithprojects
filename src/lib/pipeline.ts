import { DONE_PROJECT_STATUSES, type PROJECT_STATUS } from "./labels";

/** The steps every job goes through, from the first question to the finished work. */
export const STAGE = {
  ENQUIRY: "Enquiry",
  CONFIRMED: "Confirmed",
  ADVANCE: "Advance paid",
  WORK: "Project work",
  HANDED_OVER: "Handed over",
} as const;
export type Stage = keyof typeof STAGE;
export type ProjectStage = Exclude<Stage, "ENQUIRY">;
export const PROJECT_STAGES = ["CONFIRMED", "ADVANCE", "WORK", "HANDED_OVER"] as const satisfies readonly ProjectStage[];

type Status = keyof typeof PROJECT_STATUS;

/** The project status that putting a card in a step sets. Whether an advance is paid comes from the payments, never from a status. */
export const STAGE_STATUS = { CONFIRMED: "CONFIRMED", ADVANCE: "CONFIRMED", WORK: "DEVELOPMENT", HANDED_OVER: "DELIVERED" } as const satisfies Record<ProjectStage, Status>;

export function stageOf(status: Status, paid: boolean): ProjectStage {
  if ((DONE_PROJECT_STATUSES as readonly string[]).includes(status)) return "HANDED_OVER";
  if (status === "CONFIRMED" || status === "AWAITING_ADVANCE") return paid ? "ADVANCE" : "CONFIRMED";
  return "WORK";
}

/** What has to happen for a card to move: a project to create, a payment to record, a status to set, or a reason why it cannot. */
export type Move = { kind: "convert" } | { kind: "pay" } | { kind: "status"; status: Status } | { kind: "refused"; reason: string };

export function planMove(card: { stage: Stage; paid: boolean }, to: Stage): Move {
  if (card.stage === "ENQUIRY") return { kind: "convert" };
  if (to === "ENQUIRY") return { kind: "refused", reason: "This is already a project, so it cannot go back to an enquiry." };
  if (to === "CONFIRMED" && card.paid) return { kind: "refused", reason: "Money is already recorded for this project, so its place is Advance paid." };
  if (to === "ADVANCE" && !card.paid) return { kind: "pay" };
  return { kind: "status", status: STAGE_STATUS[to] };
}
