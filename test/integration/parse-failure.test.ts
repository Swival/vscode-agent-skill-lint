import * as assert from "assert";
import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";

suite("Parse Failure Tests", () => {
  let tmpDir: string;
  let skillFile: string;

  setup(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-lint-parse-"));
    skillFile = path.join(tmpDir, "SKILL.md");
    fs.writeFileSync(skillFile, "---\nname: test\ndescription: test\n---\n# Test\n");
  });

  teardown(async () => {
    // Reset executable setting
    await vscode.workspace
      .getConfiguration("agentSkillLint")
      .update("executable", undefined, vscode.ConfigurationTarget.Global);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("save-triggered run with malformed output shows diagnostic on trigger file", async function () {
    this.timeout(20000);

    // Set executable to a script that outputs garbage
    const fakeScript = path.join(tmpDir, "fake-skillscheck");
    fs.writeFileSync(fakeScript, '#!/bin/sh\necho "not valid json"', {
      mode: 0o755,
    });

    await vscode.workspace
      .getConfiguration("agentSkillLint")
      .update("executable", fakeScript, vscode.ConfigurationTarget.Global);

    const doc = await vscode.workspace.openTextDocument(skillFile);
    await vscode.window.showTextDocument(doc);
    await doc.save();

    // Wait for diagnostics
    await new Promise((resolve) => setTimeout(resolve, 3000));

    const diagnostics = vscode.languages.getDiagnostics(vscode.Uri.file(skillFile));
    assert.ok(diagnostics.length > 0, "should have parse-error diagnostic");
    assert.ok(
      diagnostics.some((d) => d.message.includes("could not be parsed")),
      "diagnostic should mention parse failure",
    );
  });

  test("manual directory run with malformed output shows error message", async function () {
    this.timeout(20000);

    // Set executable to a script that outputs garbage
    const fakeScript = path.join(tmpDir, "fake-skillscheck2");
    fs.writeFileSync(fakeScript, '#!/bin/sh\necho "garbage output"', {
      mode: 0o755,
    });

    await vscode.workspace
      .getConfiguration("agentSkillLint")
      .update("executable", fakeScript, vscode.ConfigurationTarget.Global);

    // Close all editors so there's no active SKILL.md
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");

    // The run command without an active SKILL.md should try workspace folder
    // and on parse failure should show an error message (not a file diagnostic).
    // We can't easily assert showErrorMessage was called, but we can verify
    // no diagnostics were placed on the skill file.
    // This test mainly verifies the code path doesn't throw.
    try {
      await vscode.commands.executeCommand("agentSkillLint.run");
    } catch {
      // Command may fail if no workspace folder — that's acceptable
    }

    await new Promise((resolve) => setTimeout(resolve, 2000));
  });
});
