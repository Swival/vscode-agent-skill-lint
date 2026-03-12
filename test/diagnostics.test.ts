import * as assert from "assert";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { findLineForCheck } from "../src/lineResolver";

describe("findLineForCheck", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-lint-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function writeSkill(content: string): string {
    const filePath = path.join(tmpDir, "SKILL.md");
    fs.writeFileSync(filePath, content);
    return filePath;
  }

  it("returns 0 for non-existent file", () => {
    assert.strictEqual(findLineForCheck("/nonexistent/SKILL.md", "1b.name.format"), 0);
  });

  it("returns 0 for file without frontmatter", () => {
    const filePath = writeSkill("# Just a heading\nSome content\n");
    assert.strictEqual(findLineForCheck(filePath, "1b.name.format"), 0);
  });

  it("finds name field in frontmatter for name checks", () => {
    const filePath = writeSkill("---\nname: my-skill\ndescription: A skill\n---\n# Body\n");
    // "name:" is on line index 1
    assert.strictEqual(findLineForCheck(filePath, "1b.name.dir-match"), 1);
  });

  it("finds description field in frontmatter for description checks", () => {
    const filePath = writeSkill("---\nname: my-skill\ndescription: A skill\n---\n# Body\n");
    // "description:" is on line index 2
    assert.strictEqual(findLineForCheck(filePath, "2a.description.short"), 2);
  });

  it("returns 0 for missing frontmatter field", () => {
    const filePath = writeSkill("---\nname: my-skill\n---\n# Body\n");
    // description is missing, so point at frontmatter opening (line 0)
    assert.strictEqual(findLineForCheck(filePath, "1b.description.missing"), 0);
  });

  it("returns first line after frontmatter for body checks", () => {
    const filePath = writeSkill("---\nname: my-skill\ndescription: test\n---\n# Body\n");
    // frontmatter ends at line 3, body starts at line 4
    assert.strictEqual(findLineForCheck(filePath, "1e.body.no-heading"), 4);
  });

  it("returns 0 when frontmatter has no closing ---", () => {
    const filePath = writeSkill("---\nname: broken\nno closing\n");
    assert.strictEqual(findLineForCheck(filePath, "1b.name.format"), 0);
  });
});
