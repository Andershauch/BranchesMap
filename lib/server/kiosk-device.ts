import "server-only";

import { cookies } from "next/headers";

import { kioskCookieName } from "@/lib/kiosk-mode";

/** True when the proxy has marked this browser as a shared kiosk screen. */
export async function isKioskDevice() {
  return (await cookies()).get(kioskCookieName)?.value === "1";
}
