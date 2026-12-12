import { describe, expect, it } from "vitest";
import { formatDuration, formatDurationShort, formatMiles, fromLocalInputValue, toLocalInputValue } from "./format";

describe("formatDuration", () => {
  it("shows hours and zero-padded minutes", () => {
    expect(formatDuration(39_900)).toBe("11 h 05 min");
  });
  it("drops hours under one hour", () => {
    expect(formatDuration(1_500)).toBe("25 min");
  });
  it("drops minutes on whole hours", () => {
    expect(formatDuration(7_200)).toBe("2 h");
  });
});

describe("formatMiles", () => {
  it("rounds to whole miles with a separator", () => {
    expect(formatMiles(662.96)).toBe("663 mi");
    expect(formatMiles(1_234.4)).toBe("1,234 mi");
  });
});

describe("local datetime input helpers", () => {
  it("produces ISO 8601 with an explicit offset", () => {
    expect(fromLocalInputValue("2026-12-13T08:00")).toMatch(/([+-]\d\d:\d\d|Z)$/);
  });
  it("round-trips through the input format", () => {
    const value = "2026-12-13T08:30";
    expect(toLocalInputValue(new Date(fromLocalInputValue(value)))).toBe(value);
  });
});

describe("formatDurationShort", () => {
  it("uses compact hours and padded minutes for table cells", () => {
    expect(formatDurationShort(42_000)).toBe("11h 40m");
    expect(formatDurationShort(7_200)).toBe("2h 00m");
  });
  it("shows minutes only under an hour", () => {
    expect(formatDurationShort(2_700)).toBe("45m");
  });
});
