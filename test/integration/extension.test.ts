import * as assert from "assert";
import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";

suite("Extension Integration Tests", () => {
  let tmpDir: string;
  let skillFile: string;

  setup(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-lint-int-"));
    skillFile = path.join(tmpDir, "SKILL.md");
    fs.writeFileSync(
      skillFile,
      "---\nname: " + path.basename(tmpDir) + "\ndescription: Test skill\n---\n# Test\n",
    );
  });

  teardown(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("diagnostics appear after opening SKILL.md", async function () {
    this.timeout(20000);
    const doc = await vscode.workspace.openTextDocument(skillFile);
    await vscode.window.showTextDocument(doc);

    // Wait for diagnostics to appear
    await waitForDiagnostics(vscode.Uri.file(skillFile), 15000);

    const diagnostics = vscode.languages.getDiagnostics(vscode.Uri.file(skillFile));
    // We expect at least some diagnostics (description.short, description.no-when, etc.)
    assert.ok(diagnostics.length > 0, `Expected diagnostics but got ${diagnostics.length}`);
    assert.strictEqual(diagnostics[0].source, "skillscheck");
  });

  test("diagnostics have correct source and code", async function () {
    this.timeout(20000);
    const doc = await vscode.workspace.openTextDocument(skillFile);
    await vscode.window.showTextDocument(doc);

    await waitForDiagnostics(vscode.Uri.file(skillFile), 15000);

    const diagnostics = vscode.languages.getDiagnostics(vscode.Uri.file(skillFile));
    for (const d of diagnostics) {
      assert.strictEqual(d.source, "skillscheck");
      assert.ok(d.code, "diagnostic should have a code");
    }
  });
});

function waitForDiagnostics(uri: vscode.Uri, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      disposable.dispose();
      reject(new Error("Timed out waiting for diagnostics"));
    }, timeoutMs);

    const disposable = vscode.languages.onDidChangeDiagnostics((e) => {
      if (e.uris.some((u) => u.fsPath === uri.fsPath)) {
        const diagnostics = vscode.languages.getDiagnostics(uri);
        if (diagnostics.length > 0) {
          clearTimeout(timeout);
          disposable.dispose();
          resolve();
        }
      }
    });
  });
}
