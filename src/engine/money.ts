export const SUPPORTED_CURRENCIES = ["INR", "USD", "EUR", "GBP"] as const;

export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

const CURRENCY_SYMBOLS: Record<Currency, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
};

/**
 * Per-field domain money ceiling: 100 billion minor units (1 billion major units).
 * Guarantees that 50,000-row sums (5e15) stay strictly below Number.MAX_SAFE_INTEGER (9.007e15).
 */
export const MAX_DOMAIN_MONEY_MINOR = 100_000_000_000;

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = -MAX_SAFE_BIGINT;
const UNSIGNED_AMOUNT_RE = /^\d+(?:\.\d{1,2})?$/;
const SIGNED_AMOUNT_RE = /^-?\d+(?:\.\d{1,2})?$/;

export function isSupportedCurrency(value: string): value is Currency {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

/**
 * Converts an exact BigInt minor-unit sum into a safe integer JS number,
 * clamping extreme out-of-range programmatic inputs so formatMoney never crashes.
 */
export function toSafeMinorNumber(value: bigint): number {
  if (value > MAX_SAFE_BIGINT) {
    return Number.MAX_SAFE_INTEGER;
  }
  if (value < MIN_SAFE_BIGINT) {
    return -Number.MAX_SAFE_INTEGER;
  }
  return Number(value);
}

export interface ParseMoneyOptions {
  allowNegative?: boolean;
  maxMinor?: number;
}

/**
 * Parses a decimal money string into exact integer minor units (e.g. paise, cents).
 * Uses string and BigInt integer operations only; never uses parseFloat.
 * Returns null if the value is invalid or exceeds maxMinor (default Number.MAX_SAFE_INTEGER).
 */
export function parseMoney(
  input: string,
  options?: ParseMoneyOptions,
): number | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const allowNegative = options?.allowNegative ?? false;
  const maxMinorBig =
    options?.maxMinor !== undefined && Number.isSafeInteger(options.maxMinor)
      ? BigInt(Math.max(0, options.maxMinor))
      : MAX_SAFE_BIGINT;
  const pattern = allowNegative ? SIGNED_AMOUNT_RE : UNSIGNED_AMOUNT_RE;
  if (!pattern.test(trimmed)) {
    return null;
  }

  const isNegative = trimmed.startsWith("-");
  const unsigned = isNegative ? trimmed.slice(1) : trimmed;
  const dotIndex = unsigned.indexOf(".");

  const wholePart = dotIndex === -1 ? unsigned : unsigned.slice(0, dotIndex);
  const fracRaw = dotIndex === -1 ? "" : unsigned.slice(dotIndex + 1);
  const fracPart = fracRaw.padEnd(2, "0");

  const minorBigInt = BigInt(wholePart) * 100n + BigInt(fracPart);
  if (minorBigInt > maxMinorBig || minorBigInt > MAX_SAFE_BIGINT) {
    return null;
  }

  const magnitude = Number(minorBigInt);
  if (magnitude === 0) {
    return 0;
  }
  return isNegative ? -magnitude : magnitude;
}

function toExactBigIntMinor(minor: number | bigint): bigint {
  if (typeof minor === "bigint") {
    return minor;
  }
  if (!Number.isSafeInteger(minor)) {
    throw new RangeError("Money must be a safe integer in minor units.");
  }
  return BigInt(minor);
}

function groupDigitsThree(digits: string): string {
  const parts: string[] = [];
  let i = digits.length;
  while (i > 3) {
    parts.push(digits.slice(i - 3, i));
    i -= 3;
  }
  parts.push(digits.slice(0, i));
  return parts.reverse().join(",");
}

function groupDigitsIndian(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const parts: string[] = [];
  let i = rest.length;
  while (i > 2) {
    parts.push(rest.slice(i - 2, i));
    i -= 2;
  }
  parts.push(rest.slice(0, i));
  return `${parts.reverse().join(",")},${lastThree}`;
}

/**
 * Formats integer minor units as a plain decimal string without currency symbols (e.g. "150.01").
 */
export function formatMinorPlain(minor: number | bigint): string {
  const big = toExactBigIntMinor(minor);
  const isNegative = big < 0n;
  const absBig = isNegative ? -big : big;
  const whole = (absBig / 100n).toString();
  const frac = (absBig % 100n).toString().padStart(2, "0");
  return `${isNegative ? "-" : ""}${whole}.${frac}`;
}

/**
 * Formats integer minor units with currency symbol and grouping (e.g. "₹150.01", "-₹50.00").
 */
export function formatMoney(minor: number | bigint, currency: Currency): string {
  const big = toExactBigIntMinor(minor);
  const isNegative = big < 0n;
  const absBig = isNegative ? -big : big;
  const wholeDigits = (absBig / 100n).toString();
  const fracDigits = (absBig % 100n).toString().padStart(2, "0");

  const groupedWhole =
    currency === "INR"
      ? groupDigitsIndian(wholeDigits)
      : groupDigitsThree(wholeDigits);
  const symbol = CURRENCY_SYMBOLS[currency];

  return `${isNegative ? "-" : ""}${symbol}${groupedWhole}.${fracDigits}`;
}
