/**
 * Mirror of backend/src/Domain/Shared/CanonicalJson.php. One byte
 * representation per value: keys sorted, no whitespace, integers, strings,
 * booleans and null only. An empty collection is `[]`.
 */
export type CanonicalValue = null | boolean | number | string | CanonicalValue[] | { [key: string]: CanonicalValue };

const ASCII_KEY = /^[\x20-\x7e]+$/;

export function canonicalJson(value: CanonicalValue): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new TypeError("Canonical JSON holds safe integers only.");
    }
    return String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  const keys = Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (keys.length === 0) {
    return "[]";
  }
  const members = keys.map((key) => {
    if (!ASCII_KEY.test(key)) {
      throw new TypeError("Canonical JSON keys are printable ASCII.");
    }
    return `${JSON.stringify(key)}:${canonicalJson(value[key] as CanonicalValue)}`;
  });
  return `{${members.join(",")}}`;
}
