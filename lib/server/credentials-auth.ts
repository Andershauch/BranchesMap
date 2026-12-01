import "server-only";

import { requestHasKioskCookie } from "@/lib/kiosk-mode";
import { buildRateLimitKey, consumeDistributedRateLimitGroup, getRateLimitClientIp } from "@/lib/server/rate-limit";
import { recordSecurityEvent } from "@/lib/server/security-events";
import { authenticateUser } from "@/lib/server/users";

const windowMs = 15 * 60 * 1000;

/**
 * The only path that can turn credentials into a session.
 *
 * The throttle lives here, not just in the login form, because the Auth.js
 * credentials callback can be called directly. The limits are looser than the
 * form limits so the form still rejects first with its own redirect.
 */
export async function authorizeCredentials({
  email,
  password,
  headers,
}: {
  email: string;
  password: string;
  headers: Headers;
}) {
  if (!email || !password || requestHasKioskCookie(headers)) {
    return null;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const throttle = await consumeDistributedRateLimitGroup([
    { key: buildRateLimitKey("auth-credentials-ip", headers), limit: 60, windowMs },
    { key: buildRateLimitKey("auth-credentials", headers, normalizedEmail), limit: 10, windowMs },
  ]);

  if (!throttle.allowed) {
    await recordSecurityEvent({
      action: "auth_throttled",
      entityType: "User",
      metadata: { flow: "credentials", email: normalizedEmail, ip: getRateLimitClientIp(headers) },
    });
    return null;
  }

  const result = await authenticateUser({ email: normalizedEmail, password });

  if (!result.ok) {
    await recordSecurityEvent({
      action: "auth_failure",
      entityType: "User",
      metadata: {
        flow: "credentials",
        reason: result.reason,
        email: normalizedEmail,
        ip: getRateLimitClientIp(headers),
      },
    });
    return null;
  }

  return result.user;
}
