import * as assert from "assert";
import { resolveSkillRoot } from "../src/resolver";

describe("resolveSkillRoot", () => {
  it("returns parent directory for nested SKILL.md", () => {
    assert.strictEqual(resolveSkillRoot("/repo/skills/my-skill/SKILL.md"), "/repo/skills/my-skill");
  });

  it("returns parent for top-level SKILL.md", () => {
    assert.strictEqual(resolveSkillRoot("/repo/SKILL.md"), "/repo");
  });

  it("handles deeply nested paths", () => {
    assert.strictEqual(resolveSkillRoot("/a/b/c/d/SKILL.md"), "/a/b/c/d");
  });

  it("handles root-level SKILL.md", () => {
    assert.strictEqual(resolveSkillRoot("/SKILL.md"), "/");
  });
});
