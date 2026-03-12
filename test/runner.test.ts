import * as assert from "assert";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { runSkillsCheck, cancelRun } from "../src/runner";
import { LintConfig } from "../src/config";

function makeConfig(overrides: Partial<LintConfig> = {}): LintConfig {
  return {
    enable: true,
    strict: false,
    runOnSave: true,
    checks: "",
    agents: "",
    executable: "",
    ...overrides,
  };
}

describe("runSkillsCheck", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-lint-runner-"));
    // Create a minimal SKILL.md for skillscheck to find
    fs.writeFileSync(
      path.join(tmpDir, "SKILL.md"),
      "---\nname: " +
        path.basename(tmpDir) +
        "\ndescription: Test skill for runner tests\n---\n# Test\n",
    );
  });

  afterEach(() => {
    cancelRun(tmpDir);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("runs skillscheck via uvx with default config", async function () {
    this.timeout(15000);
    const config = makeConfig();
    const result = await runSkillsCheck(config, tmpDir, 0);
    assert.ok(result.stdout || result.stderr, "should produce output");
    // Output should be valid JSON
    const output = result.stdout || result.stderr;
    const parsed = JSON.parse(output);
    assert.ok("skills" in parsed);
  });

  it("passes --strict when configured", async function () {
    this.timeout(15000);
    const config = makeConfig({ strict: true });
    const result = await runSkillsCheck(config, tmpDir, 0);
    const output = result.stdout || result.stderr;
    // Should still produce valid JSON
    const parsed = JSON.parse(output);
    assert.ok("skills" in parsed);
  });

  it("uses custom executable when set", async function () {
    this.timeout(15000);
    // Use 'echo' as a fake executable to verify the custom path is used
    const config = makeConfig({ executable: "echo" });
    const result = await runSkillsCheck(config, tmpDir, 0);
    // echo will just print the args, so stdout should contain --format json
    assert.ok(result.stdout.includes("--format"));
    assert.ok(result.stdout.includes("json"));
  });

  it("rejects with ENOENT for nonexistent custom executable", async function () {
    this.timeout(5000);
    const config = makeConfig({
      executable: "/nonexistent/path/to/skillscheck-fake",
    });
    try {
      await runSkillsCheck(config, tmpDir, 0);
      assert.fail("should have thrown");
    } catch (err: unknown) {
      assert.strictEqual((err as NodeJS.ErrnoException).code, "ENOENT");
    }
  });

  it("custom executable bypasses fallback chain entirely", async function () {
    this.timeout(5000);
    // Use a nonexistent executable — should NOT fall back to uvx/pipx/skillscheck
    const config = makeConfig({
      executable: "/nonexistent/skillscheck-custom",
    });
    try {
      await runSkillsCheck(config, tmpDir, 0);
      assert.fail("should have thrown");
    } catch (err: unknown) {
      // Should get ENOENT, not succeed via fallback
      assert.strictEqual((err as NodeJS.ErrnoException).code, "ENOENT");
    }
  });

  it("passes --check and --agents flags when configured", async function () {
    this.timeout(15000);
    // Use echo to verify args are passed correctly
    const config = makeConfig({
      executable: "echo",
      checks: "spec,quality",
      agents: "copilot",
    });
    const result = await runSkillsCheck(config, tmpDir, 0);
    assert.ok(result.stdout.includes("--check"));
    assert.ok(result.stdout.includes("spec,quality"));
    assert.ok(result.stdout.includes("--agents"));
    assert.ok(result.stdout.includes("copilot"));
  });
});
