import { isIP } from "node:net";

/**
 * The legacy local API does not yet enforce authenticated per-device LAN
 * sessions and route-level RBAC. Keep it loopback-only until that boundary
 * exists; UI waiter settings and a caller-supplied --host are not security.
 */
export function resolveLocalServerHost(requestedHost?: string | null): string {
  const candidate = requestedHost?.trim().toLowerCase() || "127.0.0.1";
  const host = candidate.startsWith("[") && candidate.endsWith("]")
    ? candidate.slice(1, -1)
    : candidate;

  const isIpv4Loopback = isIP(host) === 4 && host.split(".")[0] === "127";
  if (host === "localhost" || host === "::1" || isIpv4Loopback) {
    return host;
  }

  throw new Error(
    "LAN binding is disabled until authenticated device pairing and server-side RBAC are implemented."
  );
}

export function isAllowedLocalRequestOrigin(origin: string, requestHost: string): boolean {
  try {
    const parsedOrigin = new URL(origin);
    const parsedHost = new URL(`http://${requestHost}`);
    const originHost = parsedOrigin.hostname.toLowerCase().replace(/^\\[|\\]$/g, "");
    const isLoopbackOrigin = originHost === "localhost" ||
      originHost === "::1" ||
      (isIP(originHost) === 4 && originHost.split(".")[0] === "127");

    return parsedOrigin.protocol === "http:" &&
      parsedOrigin.host.toLowerCase() === parsedHost.host.toLowerCase() &&
      isLoopbackOrigin;
  } catch {
    return false;
  }
}
