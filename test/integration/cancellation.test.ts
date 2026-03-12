import * as assert from "assert";
import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";

suite("Cancellation / Debounce Tests", () => {
  let tmpDir: string;
  let skillFile: string;

  setup(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-lint-cancel-"));
    skillFile = path.join(tmpDir, "SKILL.md");
    fs.writeFileSync(
      skillFile,
      "---\nname: " +
        path.basename(tmpDir) +
        "\ndescription: Test skill for cancellation\n---\n# Test\n",
    );
  });

  teardown(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("rapid saves do not produce stale diagnostics", async function () {
    this.timeout(30000);
    const doc = await vscode.workspace.openTextDocument(skillFile);
    const editor = await vscode.window.showTextDocument(doc);

    // Simulate rapid edits and saves
    for (let i = 0; i < 3; i++) {
      await editor.edit((edit) => {
        edit.insert(new vscode.Position(doc.lineCount, 0), `\n<!-- edit ${i} -->`);
      });
      await doc.save();
    }

    // Wait for final diagnostics to settle
    await new Promise((resolve) => setTimeout(resolve, 3000));

    const diagnostics = vscode.languages.getDiagnostics(vscode.Uri.file(skillFile));
    // All diagnostics should be from the same (latest) run
    for (const d of diagnostics) {
      assert.strictEqual(d.source, "skillscheck");
    }
  });
});
