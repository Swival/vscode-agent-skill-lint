import * as fs from "fs";

/**
 * Try to find the 0-based line number for a finding based on its check type.
 * Pure function — no VS Code dependency.
 */
export function findLineForCheck(filePath: string, check: string): number {
  let content: string;
  try {
    content = fs.readFileSync(filePath, "utf-8");
  } catch {
    return 0;
  }

  return findLineForCheckInContent(content, check);
}

/**
 * Given file content and a check ID, return the 0-based line to highlight.
 */
export function findLineForCheckInContent(content: string, check: string): number {
  const lines = content.split("\n");

  // Check if file starts with frontmatter
  if (lines[0]?.trim() !== "---") {
    return 0;
  }

  // Find the closing --- of frontmatter
  let frontmatterEnd = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      frontmatterEnd = i;
      break;
    }
  }

  if (frontmatterEnd === -1) {
    return 0;
  }

  // Body checks: first line after frontmatter
  if (check.includes(".body.")) {
    return Math.min(frontmatterEnd + 1, lines.length - 1);
  }

  // Frontmatter field checks: try to find the relevant key
  // Check patterns like "1b.name.*" → look for "name:" in frontmatter
  const fieldMatch = check.match(/\d+[a-z]?\.(\w+)\./);
  if (fieldMatch) {
    const fieldName = fieldMatch[1];
    const fieldPattern = new RegExp(`^\\s*${fieldName}\\s*:`);
    for (let i = 1; i < frontmatterEnd; i++) {
      if (fieldPattern.test(lines[i])) {
        return i;
      }
    }
    // Field not found (e.g. "description.missing") — point at frontmatter opening
    return 0;
  }

  return 0;
}
