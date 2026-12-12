import { describe, expect, it } from "vitest";
import { syncedText } from "./placeSync";

const DALLAS = { label: "Dallas, TX", lat: 32.7767, lng: -96.797 };

describe("syncedText", () => {
  it("keeps what the user is typing when the input itself cleared the chosen place", () => {
    expect(syncedText(null, true, "Dallas, TXa")).toBe("Dallas, TXa");
  });

  it("clears the text when the parent clears the value (e.g. swap with an empty field)", () => {
    expect(syncedText(null, false, "Dallas, TX")).toBe("");
  });

  it("shows the label of a place set from outside (examples, saved trips, swap)", () => {
    expect(syncedText(DALLAS, false, "")).toBe("Dallas, TX");
  });
});
