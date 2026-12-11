/**
 * Origin validation helper for same-origin postMessage events from self-hosted
 * game iframes, using the standard Origin API with a safe URL fallback.
 */

interface OriginLike {
  isSameOrigin(other: OriginLike): boolean;
}

interface OriginConstructorLike {
  from(value: unknown): OriginLike;
}

function getOriginApi(): OriginConstructorLike | undefined {
  const globalObj = globalThis as unknown as { Origin?: OriginConstructorLike };
  return globalObj.Origin;
}

function extractOriginObject(
  originApi: OriginConstructorLike,
  candidate: unknown
): OriginLike {
  try {
    return originApi.from(candidate);
  } catch (err) {
    if (typeof MessageEvent !== "undefined" && candidate instanceof MessageEvent) {
      return originApi.from(candidate.origin);
    }
    throw err;
  }
}

function extractUrlString(candidate: unknown): string {
  if (typeof candidate === "string") return candidate;
  if (typeof MessageEvent !== "undefined" && candidate instanceof MessageEvent) {
    return candidate.origin;
  }
  if (candidate === globalThis) {
    return globalThis.location?.href ?? "";
  }
  return "";
}

export function isTrustedGameOrigin(
  candidate: unknown,
  trustedUrl: string
): boolean {
  try {
    const originApi = getOriginApi();
    if (originApi) {
      return extractOriginObject(originApi, candidate).isSameOrigin(
        originApi.from(trustedUrl)
      );
    }
    const candidateUrl = new URL(extractUrlString(candidate));
    const expectedUrl = new URL(trustedUrl);
    return (
      candidateUrl.origin !== "null" &&
      candidateUrl.origin === expectedUrl.origin
    );
  } catch {
    return false;
  }
}
