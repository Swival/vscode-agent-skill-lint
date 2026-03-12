import * as path from "path";

/**
 * Given the absolute path of a SKILL.md file, return the skill root directory.
 * The skill root is the immediate parent directory of the SKILL.md.
 * Assumption: one SKILL.md per skill root.
 */
export function resolveSkillRoot(skillMdPath: string): string {
  return path.dirname(skillMdPath);
}
