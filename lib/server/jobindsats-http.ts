// Shared by the web app and the import scripts, so no "server-only" import here:
// that marker throws when the scripts run outside Next.js.

export const JOBINDSATS_API_BASE_URL = "https://api.jobindsats.dk/v3";

type FetchJobindsatsOptions = {
  token: string;
  searchParams?: URLSearchParams;
  timeoutMs?: number;
  /** Waits before each new attempt. Empty means a single attempt. */
  retryDelaysMs?: number[];
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (info: { attempt: number; waitMs: number; reason: string }) => void;
};

class JobindsatsHttpError extends Error {
  constructor(
    readonly status: number,
    statusText: string,
  ) {
    super(`Jobindsats request failed (${status} ${statusText}).`);
  }
}

/** Connection errors, timeouts, 408, 429 and 5xx may pass. Other HTTP errors will not. */
export function isRetryableJobindsatsError(error: unknown) {
  if (error instanceof JobindsatsHttpError) {
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }

  return true;
}

/** Jobindsats sometimes starts its JSON with a byte order mark. */
export function parseJobindsatsJson<T>(raw: string): T {
  const clean = raw.replace(/^(﻿|ï»¿)/, "").trim();

  if (!clean) {
    throw new Error("Jobindsats returned an empty response body.");
  }

  try {
    return JSON.parse(clean) as T;
  } catch {
    throw new Error(`Could not parse Jobindsats JSON. Preview: ${clean.slice(0, 180)}`);
  }
}

async function fetchOnce<T>(url: URL, token: string, timeoutMs: number) {
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      throw new JobindsatsHttpError(response.status, response.statusText);
    }

    return parseJobindsatsJson<T>(await response.text());
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error(`Jobindsats request timed out after ${timeoutMs}ms.`);
    }

    throw error;
  }
}

function describe(error: unknown) {
  if (!(error instanceof Error)) {
    return String(error);
  }

  const cause = (error as { cause?: unknown }).cause;
  return cause instanceof Error ? `${error.message} (${cause.message})` : error.message;
}

export async function fetchJobindsatsJson<T>(
  path: string,
  {
    token,
    searchParams,
    timeoutMs = 15000,
    retryDelaysMs = [],
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    onRetry,
  }: FetchJobindsatsOptions,
): Promise<T> {
  const url = new URL(`${JOBINDSATS_API_BASE_URL}${path}`);
  if (searchParams) {
    url.search = searchParams.toString();
  }

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fetchOnce<T>(url, token, timeoutMs);
    } catch (error) {
      const waitMs = retryDelaysMs[attempt - 1];

      if (waitMs === undefined || !isRetryableJobindsatsError(error)) {
        throw new Error(describe(error), { cause: error });
      }

      onRetry?.({ attempt, waitMs, reason: describe(error) });
      await sleep(waitMs);
    }
  }
}
