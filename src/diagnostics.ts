import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { Finding } from "./parser";
import { findLineForCheckInContent } from "./lineResolver";

const diagnosticCollections = new Map<string, vscode.DiagnosticCollection>();

// Tracks which skill roots were reported by each lint root on the last run.
// Used to clear stale collections when a skill root disappears from results.
const lintRootChildren = new Map<string, Set<string>>();

export function getOrCreateCollection(skillRoot: string): vscode.DiagnosticCollection {
  let collection = diagnosticCollections.get(skillRoot);
  if (!collection) {
    collection = vscode.languages.createDiagnosticCollection(`skillscheck:${skillRoot}`);
    diagnosticCollections.set(skillRoot, collection);
  }
  return collection;
}

export function clearCollection(skillRoot: string): void {
  const collection = diagnosticCollections.get(skillRoot);
  if (collection) {
    collection.clear();
  }
}

export function clearAllCollections(): void {
  for (const collection of diagnosticCollections.values()) {
    collection.clear();
  }
}

export function disposeAllCollections(): void {
  for (const collection of diagnosticCollections.values()) {
    collection.dispose();
  }
  diagnosticCollections.clear();
  lintRootChildren.clear();
}

function severityFromLevel(level: Finding["level"]): vscode.DiagnosticSeverity {
  switch (level) {
    case "error":
      return vscode.DiagnosticSeverity.Error;
    case "warning":
      return vscode.DiagnosticSeverity.Warning;
    case "info":
      return vscode.DiagnosticSeverity.Information;
  }
}

const DIAGNOSTIC_SOURCE = "skillscheck";

function makeDiagnostic(f: Finding, fileContent: string): vscode.Diagnostic {
  const line = findLineForCheckInContent(fileContent, f.check);
  const range = new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER);
  const diag = new vscode.Diagnostic(range, f.message, severityFromLevel(f.level));
  diag.source = DIAGNOSTIC_SOURCE;
  if (f.sourceUrl) {
    diag.code = {
      value: f.check,
      target: vscode.Uri.parse(f.sourceUrl),
    };
  } else {
    diag.code = f.check;
  }
  return diag;
}

function groupBy<T>(items: T[], keyFn: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyFn(item);
    let group = map.get(key);
    if (!group) {
      group = [];
      map.set(key, group);
    }
    group.push(item);
  }
  return map;
}

function readFileContent(filePath: string): string {
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch {
    return "";
  }
}

/**
 * Apply findings to diagnostics. Findings are grouped by the skill root
 * derived from each finding's path (parent dir of the SKILL.md), so
 * workspace-wide runs still produce per-skill-root collections and
 * don't mix diagnostics across skill roots.
 *
 * @param lintRoot The directory that was passed to skillscheck.
 *   Used to clear stale collections for skill roots that no longer
 *   have findings (e.g. a skill that was fixed).
 */
export function applyFindings(lintRoot: string, findings: Finding[]): void {
  const bySkillRoot = groupBy(findings, (f) => path.dirname(f.path));
  const currentRoots = new Set<string>(bySkillRoot.keys());

  // Clear stale collections: any skill root that was reported by a previous
  // run of this same lint root but is absent from the current results.
  const previousRoots = lintRootChildren.get(lintRoot);
  if (previousRoots) {
    for (const oldRoot of previousRoots) {
      if (!currentRoots.has(oldRoot)) {
        clearCollection(oldRoot);
      }
    }
  }

  // Also clear the lint root's own collection if it's not in the current set
  if (!currentRoots.has(lintRoot)) {
    clearCollection(lintRoot);
  }

  // Record the current set of child roots for next time
  lintRootChildren.set(lintRoot, currentRoots);

  // Apply diagnostics per skill root
  for (const [skillRoot, rootFindings] of bySkillRoot) {
    const collection = getOrCreateCollection(skillRoot);
    collection.clear();

    const byFile = groupBy(rootFindings, (f) => f.path);

    for (const [filePath, fileFindings] of byFile) {
      const content = readFileContent(filePath);
      const uri = vscode.Uri.file(filePath);
      collection.set(
        uri,
        fileFindings.map((f) => makeDiagnostic(f, content)),
      );
    }
  }
}

export function applyParseError(
  skillRoot: string,
  triggerFilePath: string,
  errorMessage: string,
): void {
  const collection = getOrCreateCollection(skillRoot);
  collection.clear();
  const uri = vscode.Uri.file(triggerFilePath);
  const range = new vscode.Range(0, 0, 0, Number.MAX_SAFE_INTEGER);
  const diag = new vscode.Diagnostic(range, errorMessage, vscode.DiagnosticSeverity.Error);
  diag.source = DIAGNOSTIC_SOURCE;
  collection.set(uri, [diag]);
}
