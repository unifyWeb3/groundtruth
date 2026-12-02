// Formatting helpers. Every number the console shows is shown with its unit,
// because a bare "9990" means nothing to the reader who has to act on it.

export function bpsToPercent(bps: number): string {
  if (!Number.isFinite(bps)) return "-";
  return `${(bps / 100).toFixed(2)}%`;
}

export function weiToGen(wei: number | string): string {
  if (typeof wei === "string") {
    // Exact decimal string: a wei amount above 2^53 does not fit a number.
    let value: bigint;
    try {
      value = BigInt(wei);
    } catch {
      return "-";
    }
    if (value < 0n) return "-";
    const whole = value / 1_000_000_000_000_000_000n;
    const fraction = value % 1_000_000_000_000_000_000n;
    if (whole === 0n && fraction === 0n) return "0 GEN";
    const text = `${whole}.${fraction.toString().padStart(18, "0")}`.replace(/0+$/, "");
    const number = Number(text);
    if (!Number.isFinite(number)) return `${whole} GEN`;
    if (number === 0) return "0 GEN";
    if (number < 0.000001) return `${number.toExponential(2)} GEN`;
    return `${number.toLocaleString(undefined, { maximumFractionDigits: 6 })} GEN`;
  }
  if (!Number.isFinite(wei)) return "-";
  const gen = wei / 1e18;
  if (gen === 0) return "0 GEN";
  if (gen < 0.000001) return `${gen.toExponential(2)} GEN`;
  return `${gen.toLocaleString(undefined, { maximumFractionDigits: 6 })} GEN`;
}

export function formatTimestamp(seconds: number): string {
  if (!seconds || seconds <= 0) return "never";
  const date = new Date(seconds * 1000);
  return date.toISOString().replace("T", " ").replace(".000Z", " UTC");
}

export function relativeTime(seconds: number): string {
  if (!seconds || seconds <= 0) return "never";
  const delta = Math.floor(Date.now() / 1000 - seconds);
  if (delta < 0) return "just now";
  if (delta < 60) return `${delta}s ago`;
  if (delta < 3600) return `${Math.floor(delta / 60)}m ago`;
  if (delta < 86400) return `${Math.floor(delta / 3600)}h ago`;
  return `${Math.floor(delta / 86400)}d ago`;
}

export function shortAddress(value: string): string {
  if (!value) return "";
  if (value.length <= 12) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function shortHash(value: string): string {
  if (!value) return "";
  if (value.length <= 14) return value;
  return `${value.slice(0, 10)}…${value.slice(-6)}`;
}

export function titleCase(value: string): string {
  return value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}
