import * as assert from "assert";
import { parseSkillsCheckOutput } from "../src/parser";

describe("parseSkillsCheckOutput", () => {
  it("parses valid output with findings", () => {
    const input = JSON.stringify({
      skills: {
        "my-skill": {
          spec: [
            {
              level: "error",
              check: "1b.name.dir-match",
              message: "name does not match directory",
              path: "/tmp/my-skill/SKILL.md",
              source_url: "https://agentskills.io/specification",
            },
          ],
          quality: [
            {
              level: "warning",
              check: "2a.description.short",
              message: "description is too short",
              path: "/tmp/my-skill/SKILL.md",
              source_url: "https://agentskills.io/specification",
            },
          ],
        },
      },
      agents: {},
      summary: { skills: 1, errors: 1, warnings: 1, info: 0 },
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings.length, 2);
    assert.strictEqual(result.data.findings[0].level, "error");
    assert.strictEqual(result.data.findings[0].check, "1b.name.dir-match");
    assert.strictEqual(result.data.findings[1].level, "warning");
    assert.strictEqual(result.data.summary.errors, 1);
    assert.strictEqual(result.data.summary.warnings, 1);
  });

  it("parses valid output with no findings", () => {
    const input = JSON.stringify({
      skills: {},
      agents: {},
      summary: { skills: 0, errors: 0, warnings: 0, info: 0 },
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings.length, 0);
  });

  it("returns error for invalid JSON", () => {
    const result = parseSkillsCheckOutput("not json at all");
    assert.strictEqual(result.ok, false);
    if (result.ok) return;
    assert.ok(result.error.error.includes("Invalid JSON"));
    assert.strictEqual(result.error.rawOutput, "not json at all");
  });

  it("returns error for missing skills key", () => {
    const result = parseSkillsCheckOutput(JSON.stringify({ agents: {} }));
    assert.strictEqual(result.ok, false);
    if (result.ok) return;
    assert.ok(result.error.error.includes("Missing 'skills'"));
  });

  it("returns error when skills is not an object", () => {
    const result = parseSkillsCheckOutput(JSON.stringify({ skills: "not-object" }));
    assert.strictEqual(result.ok, false);
  });

  it("skips findings with missing required fields", () => {
    const input = JSON.stringify({
      skills: {
        "my-skill": {
          spec: [
            { level: "error", check: "1b.name.format" },
            {
              level: "error",
              check: "1b.name.dir-match",
              message: "valid finding",
              path: "/tmp/SKILL.md",
            },
          ],
        },
      },
      summary: { skills: 1, errors: 1, warnings: 0, info: 0 },
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings.length, 1);
    assert.strictEqual(result.data.findings[0].message, "valid finding");
  });

  it("normalizes unknown level values to info", () => {
    const input = JSON.stringify({
      skills: {
        s: {
          spec: [
            {
              level: "notice",
              check: "x",
              message: "m",
              path: "/tmp/SKILL.md",
            },
          ],
        },
      },
      summary: {},
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings[0].level, "info");
  });

  it("handles missing summary gracefully", () => {
    const input = JSON.stringify({
      skills: {},
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.summary.errors, 0);
  });

  it("preserves source_url when present", () => {
    const input = JSON.stringify({
      skills: {
        s: {
          spec: [
            {
              level: "error",
              check: "x",
              message: "m",
              path: "/tmp/SKILL.md",
              source_url: "https://example.com",
            },
          ],
        },
      },
      summary: {},
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings[0].sourceUrl, "https://example.com");
  });

  it("sets sourceUrl undefined when source_url missing", () => {
    const input = JSON.stringify({
      skills: {
        s: {
          spec: [{ level: "error", check: "x", message: "m", path: "/tmp/SKILL.md" }],
        },
      },
      summary: {},
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings[0].sourceUrl, undefined);
  });

  it("includes findings from agents section", () => {
    const input = JSON.stringify({
      skills: {
        "my-skill": {
          spec: [
            {
              level: "error",
              check: "1b.name.format",
              message: "name invalid",
              path: "/tmp/my-skill/SKILL.md",
            },
          ],
        },
      },
      agents: {
        copilot: {
          compatibility: [
            {
              level: "warning",
              check: "agent.copilot.missing-trigger",
              message: "no trigger defined for copilot",
              path: "/tmp/my-skill/SKILL.md",
              source_url: "https://agentskills.io/agents/copilot",
            },
          ],
        },
      },
      summary: { skills: 1, errors: 1, warnings: 1, info: 0 },
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings.length, 2);
    assert.strictEqual(result.data.findings[0].check, "1b.name.format");
    assert.strictEqual(result.data.findings[1].check, "agent.copilot.missing-trigger");
    assert.strictEqual(result.data.findings[1].sourceUrl, "https://agentskills.io/agents/copilot");
  });

  it("handles empty agents section", () => {
    const input = JSON.stringify({
      skills: {},
      agents: {},
      summary: { skills: 0, errors: 0, warnings: 0, info: 0 },
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings.length, 0);
  });

  it("handles missing agents section gracefully", () => {
    const input = JSON.stringify({
      skills: {},
      summary: { skills: 0, errors: 0, warnings: 0, info: 0 },
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings.length, 0);
  });

  it("handles multiple skills", () => {
    const input = JSON.stringify({
      skills: {
        "skill-a": {
          spec: [
            {
              level: "error",
              check: "a",
              message: "err-a",
              path: "/a/SKILL.md",
            },
          ],
        },
        "skill-b": {
          quality: [
            {
              level: "warning",
              check: "b",
              message: "warn-b",
              path: "/b/SKILL.md",
            },
          ],
        },
      },
      summary: { skills: 2, errors: 1, warnings: 1, info: 0 },
    });

    const result = parseSkillsCheckOutput(input);
    assert.strictEqual(result.ok, true);
    if (!result.ok) return;
    assert.strictEqual(result.data.findings.length, 2);
    assert.strictEqual(result.data.findings[0].path, "/a/SKILL.md");
    assert.strictEqual(result.data.findings[1].path, "/b/SKILL.md");
  });
});
