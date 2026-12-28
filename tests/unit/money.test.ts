import { describe, expect, it } from "vitest";
import { formatBps, formatCompact, formatMoney, parsePercent, parseRupees, percentOf, splitByBps, sum, toRupeeInput } from "@/lib/money";

describe("money", () => {
  it("reads what people type", () => {
    expect(parseRupees("30,000")).toBe(3_000_000n);
    expect(parseRupees("₹ 1500.5")).toBe(150_050n);
    expect(parseRupees("Rs. 0.07")).toBe(7n);
    expect(parseRupees("-500")).toBe(-50_000n);
    for (const bad of ["", "abc", "1.234", "1e5", "12..3"]) expect(parseRupees(bad)).toBeNull();
  });

  it("writes Indian grouping and shows paise only when there are some", () => {
    expect(formatMoney(12_500_000n)).toBe("₹1,25,000");
    expect(formatMoney(1_23_45_678_90n)).toBe("₹1,23,45,678.90");
    expect(formatMoney(-50_000n)).toBe("−₹500");
    expect(formatMoney(null)).toBe("—");
    expect(formatCompact(125_000)).toBe("₹1.3L");
    expect(toRupeeInput(parseRupees("1500.05"))).toBe("1500.05");
  });

  it("takes percentages without floating point", () => {
    expect(percentOf(3_000_000n, 1000)).toBe(300_000n);
    expect(percentOf(333n, 5000)).toBe(167n);
    expect(percentOf(-333n, 5000)).toBe(-167n);
    expect(parsePercent("12.5%")).toBe(1250);
    expect(parsePercent("100.01")).toBeNull();
    expect(formatBps(1250)).toBe("12.5%");
  });

  it("never loses or invents a paisa when splitting", () => {
    for (let amount = -250n; amount <= 250n; amount += 1n) {
      for (const share of [0, 1, 3333, 5000, 6667, 10_000]) expect(sum(splitByBps(amount, [share, 10_000 - share]))).toBe(amount);
    }
    expect(splitByBps(101n, [5000, 5000])).toEqual([51n, 50n]);
    expect(() => splitByBps(100n, [5000, 4000])).toThrow("100%");
  });
});
