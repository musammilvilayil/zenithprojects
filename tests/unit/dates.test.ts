import { afterEach, describe, expect, it, vi } from "vitest";
import { addMonths, dayStart, daysBetween, endOfMonth, isDay, monthsBetween, relativeDay, resolveRange, startOfWeek, today } from "@/lib/dates";

afterEach(() => {
  vi.useRealTimers();
});

describe("dates", () => {
  it("uses the calendar day in India, not in UTC", () => {
    expect(today(new Date("2026-03-31T18:29:59Z"))).toBe("2026-03-31");
    expect(today(new Date("2026-03-31T18:30:00Z"))).toBe("2026-04-01");
    expect(dayStart("2026-04-01").toISOString()).toBe("2026-03-31T18:30:00.000Z");
  });

  it("handles month ends, leap years and impossible dates", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
    expect(isDay("2026-02-30")).toBe(false);
    expect(monthsBetween("2025-11-20", "2026-02-01")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(daysBetween("2026-02-27", "2026-03-01")).toBe(2);
    expect(startOfWeek("2026-12-20")).toBe("2026-12-14");
    expect(relativeDay("2026-12-23", "2026-12-22")).toBe("Tomorrow");
  });

  it("works out each date filter", () => {
    vi.useFakeTimers({ now: new Date("2026-12-22T06:00:00Z"), toFake: ["Date"] });
    expect(resolveRange({ range: "today" })).toMatchObject({ from: "2026-12-22", to: "2026-12-22" });
    expect(resolveRange({ range: "week" })).toMatchObject({ from: "2026-12-21", to: "2026-12-27" });
    expect(resolveRange({ range: "month" })).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(resolveRange({ range: "year" })).toMatchObject({ from: "2026-01-01", to: "2026-12-31" });
    expect(resolveRange({ range: "custom", from: "2026-05-10", to: "2026-05-01" })).toMatchObject({ from: "2026-05-01", to: "2026-05-10" });
    expect(resolveRange({ range: "nonsense", from: "x" })).toMatchObject({ preset: "month" });
  });
});
