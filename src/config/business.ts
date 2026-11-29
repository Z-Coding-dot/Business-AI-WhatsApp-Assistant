/** Single-business MVP default; can be overridden per deployment via the environment. */
export const DEFAULT_BUSINESS_ID = "demo-business";

export function getDefaultBusinessId(): string {
  return process.env.DEFAULT_BUSINESS_ID?.trim() || DEFAULT_BUSINESS_ID;
}
