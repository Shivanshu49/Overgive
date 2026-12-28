import { describe, expect, it } from "vitest";

describe("project setup", () => {
  it("runs unit tests with strict TypeScript", () => {
    const minorUnits: number = 10000;
    expect(Number.isInteger(minorUnits)).toBe(true);
  });
});
