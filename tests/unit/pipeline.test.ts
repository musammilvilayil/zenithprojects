import { describe, expect, it } from "vitest";
import { planMove, stageOf } from "@/lib/pipeline";

describe("board steps", () => {
  it("places a project by its status and by whether money came in", () => {
    expect(stageOf("CONFIRMED", false)).toBe("CONFIRMED");
    expect(stageOf("AWAITING_ADVANCE", false)).toBe("CONFIRMED");
    expect(stageOf("CONFIRMED", true)).toBe("ADVANCE");
    for (const status of ["PLANNING", "DEVELOPMENT", "TESTING", "PRESENTED", "REVISION_REQUIRED"] as const) expect(stageOf(status, false)).toBe("WORK");
    expect(stageOf("DELIVERED", false)).toBe("HANDED_OVER");
    expect(stageOf("COMPLETED", true)).toBe("HANDED_OVER");
  });

  it("knows what each move needs", () => {
    expect(planMove({ stage: "ENQUIRY", paid: false }, "WORK")).toEqual({ kind: "convert" });
    expect(planMove({ stage: "CONFIRMED", paid: false }, "ADVANCE")).toEqual({ kind: "pay" });
    expect(planMove({ stage: "WORK", paid: true }, "ADVANCE")).toEqual({ kind: "status", status: "CONFIRMED" });
    expect(planMove({ stage: "ADVANCE", paid: true }, "WORK")).toEqual({ kind: "status", status: "DEVELOPMENT" });
    expect(planMove({ stage: "WORK", paid: true }, "HANDED_OVER")).toEqual({ kind: "status", status: "DELIVERED" });
  });

  it("refuses moves that would hide a project or a payment", () => {
    expect(planMove({ stage: "CONFIRMED", paid: false }, "ENQUIRY").kind).toBe("refused");
    expect(planMove({ stage: "WORK", paid: true }, "CONFIRMED").kind).toBe("refused");
  });
});
