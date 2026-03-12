export interface Finding {
  level: "error" | "warning" | "info";
  check: string;
  message: string;
  path: string;
  sourceUrl?: string;
}

export interface ParsedOutput {
  findings: Finding[];
  summary: { skills: number; errors: number; warnings: number; info: number };
}

export interface ParseError {
  error: string;
  rawOutput: string;
}

export type ParseResult = { ok: true; data: ParsedOutput } | { ok: false; error: ParseError };

function collectFindings(
  section: Record<string, Record<string, unknown[]>>,
  findings: Finding[],
): void {
  for (const name of Object.keys(section)) {
    const categories = section[name];
    if (typeof categories !== "object" || categories === null) continue;

    for (const category of Object.keys(categories)) {
      const items = categories[category];
      if (!Array.isArray(items)) continue;

      for (const item of items) {
        if (
          typeof item !== "object" ||
          item === null ||
          typeof (item as Record<string, unknown>).level !== "string" ||
          typeof (item as Record<string, unknown>).check !== "string" ||
          typeof (item as Record<string, unknown>).message !== "string" ||
          typeof (item as Record<string, unknown>).path !== "string"
        ) {
          continue;
        }

        const f = item as Record<string, unknown>;
        const level = f.level as string;
        const normalizedLevel: Finding["level"] =
          level === "error" ? "error" : level === "warning" ? "warning" : "info";

        findings.push({
          level: normalizedLevel,
          check: f.check as string,
          message: f.message as string,
          path: f.path as string,
          sourceUrl: typeof f.source_url === "string" ? f.source_url : undefined,
        });
      }
    }
  }
}

export function parseSkillsCheckOutput(raw: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      error: { error: "Invalid JSON from skillscheck", rawOutput: raw },
    };
  }

  if (typeof json !== "object" || json === null || !("skills" in json)) {
    return {
      ok: false,
      error: {
        error: "Missing 'skills' key in skillscheck output",
        rawOutput: raw,
      },
    };
  }

  const obj = json as Record<string, unknown>;
  const skills = obj.skills as Record<string, Record<string, unknown[]>> | null;

  if (typeof skills !== "object" || skills === null) {
    return {
      ok: false,
      error: {
        error: "'skills' is not an object in skillscheck output",
        rawOutput: raw,
      },
    };
  }

  const findings: Finding[] = [];

  // Extract findings from both "skills" and "agents" — same nested shape
  const agents = obj.agents as Record<string, Record<string, unknown[]>> | undefined;

  for (const section of [skills, agents]) {
    if (typeof section !== "object" || section === null) continue;
    collectFindings(section, findings);
  }

  const rawSummary = obj.summary as Record<string, number> | undefined;
  const summary = {
    skills: rawSummary?.skills ?? 0,
    errors: rawSummary?.errors ?? 0,
    warnings: rawSummary?.warnings ?? 0,
    info: rawSummary?.info ?? 0,
  };

  return { ok: true, data: { findings, summary } };
}
