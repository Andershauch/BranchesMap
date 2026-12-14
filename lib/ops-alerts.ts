const emailPattern = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const maxRecipients = 5;

export const importWorkflowUrl = "https://github.com/Andershauch/BranchesMap/actions/workflows/jobindsats-daily.yml";

/** Reads a comma, semicolon or space separated list. Anything that is not an address is ignored. */
export function parseAlertRecipients(value: string | undefined) {
  const addresses = (value ?? "")
    .split(/[\s,;]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => emailPattern.test(entry));

  return [...new Set(addresses)].slice(0, maxRecipients);
}

export type ImportHealth = {
  freshness: "ok" | "stale" | "never";
  lastCompletedAt: Date | null;
  lastRunStatus: string | null;
};

export type OperationsAlert = { subject: string; text: string };

function formatWhen(date: Date) {
  return new Intl.DateTimeFormat("da-DK", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Copenhagen",
  }).format(date);
}

function footer(adminUrl: string) {
  return [
    "",
    "Importen kører i Docker på importserveren. Se loggen med: docker compose logs jobindsats-import",
    `Adminoversigten: ${adminUrl}`,
    "",
    "Beskeden kommer fra JOBVEJ og sendes kun, når der er noget at gøre.",
  ].join("\n");
}

/** Returns null when the import is healthy, so nobody is mailed for nothing. */
export function buildImportHealthAlert(health: ImportHealth, { adminUrl }: { adminUrl: string }): OperationsAlert | null {
  const lines: string[] = [];

  if (health.freshness === "never") {
    lines.push("Der er aldrig kørt en vellykket Jobindsats-import. Kommunesiderne viser derfor ikke officielle tal.");
  } else if (health.freshness === "stale" && health.lastCompletedAt) {
    lines.push(
      `Jobindsats-importen har ikke kørt vellykket i over 3 døgn. Seneste vellykkede import var ${formatWhen(health.lastCompletedAt)}. Kommunesiderne viser derfor ældre tal.`,
    );
  } else if (health.lastRunStatus === "failed") {
    lines.push("Det seneste forsøg på at hente Jobindsats-tal mislykkedes. Siderne viser stadig de seneste tal, men tjek årsagen.");
  } else {
    return null;
  }

  return {
    subject: "JOBVEJ: Jobindsats-importen skal tjekkes",
    text: [...lines, footer(adminUrl)].join("\n"),
  };
}

export function buildWorkflowFailureAlert({ runId, adminUrl }: { runId: string | null; adminUrl: string }): OperationsAlert {
  const runLine = runId ? `Kørslen: https://github.com/Andershauch/BranchesMap/actions/runs/${runId}` : null;

  return {
    subject: "JOBVEJ: Det daglige Jobindsats-job fejlede",
    text: [
      "En manuel kørsel af Jobindsats-importen i GitHub Actions fejlede.",
      ...(runLine ? [runLine] : []),
      `Se kørslerne: ${importWorkflowUrl}`,
      footer(adminUrl),
    ].join("\n"),
  };
}

export function buildTestAlert({ adminUrl }: { adminUrl: string }): OperationsAlert {
  return {
    subject: "JOBVEJ: Testbesked om driftsadvarsler",
    text: ["Det her er en test. Hvis du kan læse den, virker driftsadvarslerne.", footer(adminUrl)].join("\n"),
  };
}
