import { describe, expect, it } from "vitest";
import {
  SUPPORTED_CURRENCIES,
  formatMinorPlain,
  formatMoney,
  isSupportedCurrency,
  parseMoney,
} from "@/engine/money";

describe("parseMoney", () => {
  it("parses valid amounts into exact integer minor units", () => {
    expect(parseMoney("0")).toBe(0);
    expect(parseMoney("0.00")).toBe(0);
    expect(parseMoney("0.01")).toBe(1);
    expect(parseMoney("99.99")).toBe(9999);
    expect(parseMoney("1000")).toBe(100000);
    expect(parseMoney("1000.5")).toBe(100050);
    expect(parseMoney("1000.50")).toBe(100050);
    expect(parseMoney("  25.01  ")).toBe(2501);
  });

  it("handles very large safe integer values without float precision loss", () => {
    // 90071992547409.91 * 100 === Number.MAX_SAFE_INTEGER (9007199254740991)
    expect(parseMoney("90071992547409.91")).toBe(Number.MAX_SAFE_INTEGER);
    expect(parseMoney("10000000000.99")).toBe(1000000000099);
  });

  it("rejects values that exceed Number.MAX_SAFE_INTEGER in minor units", () => {
    expect(parseMoney("90071992547409.92")).toBeNull();
    expect(parseMoney("99999999999999999999")).toBeNull();
  });

  it("rejects commas, currency symbols, exponents, negatives and >2 decimals", () => {
    expect(parseMoney("1,000.00")).toBeNull();
    expect(parseMoney("1,000")).toBeNull();
    expect(parseMoney("₹100.00")).toBeNull();
    expect(parseMoney("$100")).toBeNull();
    expect(parseMoney("€50.00")).toBeNull();
    expect(parseMoney("£50.00")).toBeNull();
    expect(parseMoney("1e3")).toBeNull();
    expect(parseMoney("1E2")).toBeNull();
    expect(parseMoney("-5.00")).toBeNull();
    expect(parseMoney("-0.01")).toBeNull();
    expect(parseMoney("+10.00")).toBeNull();
    expect(parseMoney("10.001")).toBeNull();
    expect(parseMoney("0.999")).toBeNull();
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("   ")).toBeNull();
    expect(parseMoney(".50")).toBeNull();
    expect(parseMoney("100.")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("10 00")).toBeNull();
  });

  it("supports negative values only when allowNegative is true", () => {
    expect(parseMoney("-50.00", { allowNegative: true })).toBe(-5000);
    expect(parseMoney("-0.01", { allowNegative: true })).toBe(-1);
    expect(parseMoney("-0", { allowNegative: true })).toBe(0);
    expect(Object.is(parseMoney("-0", { allowNegative: true }), 0)).toBe(true);
    expect(parseMoney("-90071992547409.92", { allowNegative: true })).toBeNull();
  });
});

describe("formatMoney", () => {
  it("formats positive, zero and negative amounts for all supported currencies", () => {
    expect(SUPPORTED_CURRENCIES).toEqual(["INR", "USD", "EUR", "GBP"]);
    expect(formatMoney(0, "INR")).toBe("₹0.00");
    expect(formatMoney(1, "INR")).toBe("₹0.01");
    expect(formatMoney(15001, "INR")).toBe("₹150.01");
    expect(formatMoney(100000, "INR")).toBe("₹1,000.00");
    expect(formatMoney(10000000, "INR")).toBe("₹1,00,000.00");
    expect(formatMoney(-5000, "INR")).toBe("-₹50.00");
    expect(formatMoney(123456789, "USD")).toBe("$1,234,567.89");
    expect(formatMoney(-9999, "EUR")).toBe("-€99.99");
    expect(formatMoney(5050, "GBP")).toBe("£50.50");
  });

  it("formats very large safe integers accurately", () => {
    expect(formatMoney(Number.MAX_SAFE_INTEGER, "USD")).toBe(
      "$90,071,992,547,409.91",
    );
    expect(formatMoney(-Number.MAX_SAFE_INTEGER, "USD")).toBe(
      "-$90,071,992,547,409.91",
    );
  });

  it("throws when passed a non-integer or unsafe number", () => {
    expect(() => formatMoney(10.5, "INR")).toThrow(RangeError);
    expect(() => formatMoney(Number.NaN, "INR")).toThrow(RangeError);
    expect(() => formatMoney(Number.POSITIVE_INFINITY, "USD")).toThrow(RangeError);
    expect(() => formatMoney(Number.MAX_SAFE_INTEGER + 1, "USD")).toThrow(RangeError);
  });

  it("formats plain decimal minor units without currency symbols", () => {
    expect(formatMinorPlain(0)).toBe("0.00");
    expect(formatMinorPlain(15001)).toBe("150.01");
    expect(formatMinorPlain(-5000)).toBe("-50.00");
  });

  it("checks supported currencies strictly", () => {
    expect(isSupportedCurrency("INR")).toBe(true);
    expect(isSupportedCurrency("USD")).toBe(true);
    expect(isSupportedCurrency("EUR")).toBe(true);
    expect(isSupportedCurrency("GBP")).toBe(true);
    expect(isSupportedCurrency("JPY")).toBe(false);
    expect(isSupportedCurrency("inr")).toBe(false);
  });
});
