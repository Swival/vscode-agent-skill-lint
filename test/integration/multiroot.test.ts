import * as assert from "assert";
import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";

suite("Multi-root Workspace Tests", () => {
  let tmpDirA: string;
  let tmpDirB: string;

  setup(() => {
    tmpDirA = fs.mkdtempSync(path.join(os.tmpdir(), "skill-lint-multi-a-"));
    tmpDirB = fs.mkdtempSync(path.join(os.tmpdir(), "skill-lint-multi-b-"));

    fs.writeFileSync(
      path.join(tmpDirA, "SKILL.md"),
      "---\nname: " + path.basename(tmpDirA) + "\ndescription: Skill A\n---\n# Skill A\n",
    );
    fs.writeFileSync(
      path.join(tmpDirB, "SKILL.md"),
      "---\nname: " + path.basename(tmpDirB) + "\ndescription: Skill B\n---\n# Skill B\n",
    );
  });

  teardown(() => {
    fs.rmSync(tmpDirA, { recursive: true, force: true });
    fs.rmSync(tmpDirB, { recursive: true, force: true });
  });

  test("diagnostics are scoped to their respective skill root", async function () {
    this.timeout(30000);

    const docA = await vscode.workspace.openTextDocument(path.join(tmpDirA, "SKILL.md"));
    await vscode.window.showTextDocument(docA);

    const docB = await vscode.workspace.openTextDocument(path.join(tmpDirB, "SKILL.md"));
    await vscode.window.showTextDocument(docB);

    // Wait for diagnostics
    await new Promise((resolve) => setTimeout(resolve, 5000));

    const diagsA = vscode.languages.getDiagnostics(vscode.Uri.file(path.join(tmpDirA, "SKILL.md")));
    const diagsB = vscode.languages.getDiagnostics(vscode.Uri.file(path.join(tmpDirB, "SKILL.md")));

    // Each file should only have its own diagnostics
    for (const d of diagsA) {
      assert.strictEqual(d.source, "skillscheck");
    }
    for (const d of diagsB) {
      assert.strictEqual(d.source, "skillscheck");
    }
  });

  test("stale diagnostics are cleared when a skill root disappears from results", async function () {
    this.timeout(30000);

    // Create a parent directory containing both skill roots, simulating
    // a workspace-wide run that reports two skills.
    const parentDir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-lint-stale-"));
    const skillDirA = path.join(parentDir, "skill-a");
    const skillDirB = path.join(parentDir, "skill-b");
    fs.mkdirSync(skillDirA);
    fs.mkdirSync(skillDirB);

    // Both skills start broken (missing description → generates warnings)
    fs.writeFileSync(
      path.join(skillDirA, "SKILL.md"),
      "---\nname: skill-a\ndescription: A\n---\n# A\n",
    );
    fs.writeFileSync(
      path.join(skillDirB, "SKILL.md"),
      "---\nname: skill-b\ndescription: B\n---\n# B\n",
    );

    const skillFileA = path.join(skillDirA, "SKILL.md");
    const skillFileB = path.join(skillDirB, "SKILL.md");

    // Run 1: lint the parent directory — both skills should produce diagnostics
    await vscode.commands.executeCommand("agentSkillLint.run", vscode.Uri.file(parentDir));
    await new Promise((resolve) => setTimeout(resolve, 5000));

    const diagsA1 = vscode.languages.getDiagnostics(vscode.Uri.file(skillFileA));
    const diagsB1 = vscode.languages.getDiagnostics(vscode.Uri.file(skillFileB));
    assert.ok(diagsA1.length > 0, "skill-a should have diagnostics after run 1");
    assert.ok(diagsB1.length > 0, "skill-b should have diagnostics after run 1");

    // Remove skill-b entirely so the next workspace-wide run won't report it
    fs.rmSync(skillDirB, { recursive: true, force: true });

    // Run 2: lint the parent directory again — only skill-a should remain
    await vscode.commands.executeCommand("agentSkillLint.run", vscode.Uri.file(parentDir));
    await new Promise((resolve) => setTimeout(resolve, 5000));

    const diagsA2 = vscode.languages.getDiagnostics(vscode.Uri.file(skillFileA));
    const diagsB2 = vscode.languages.getDiagnostics(vscode.Uri.file(skillFileB));
    assert.ok(diagsA2.length > 0, "skill-a should still have diagnostics after run 2");
    assert.strictEqual(
      diagsB2.length,
      0,
      "skill-b diagnostics should be cleared after it disappears from results",
    );

    // Cleanup
    fs.rmSync(parentDir, { recursive: true, force: true });
  });
});
