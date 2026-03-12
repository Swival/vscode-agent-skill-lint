import * as vscode from "vscode";
import * as path from "path";
import { getConfig } from "./config";
import { resolveSkillRoot } from "./resolver";
import { runSkillsCheck, cancelAll } from "./runner";
import { parseSkillsCheckOutput } from "./parser";
import {
  applyFindings,
  applyParseError,
  clearAllCollections,
  disposeAllCollections,
} from "./diagnostics";

let outputChannel: vscode.OutputChannel;
let statusBarItem: vscode.StatusBarItem;

export function activate(context: vscode.ExtensionContext): void {
  outputChannel = vscode.window.createOutputChannel("Agent Skill Lint");
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
  statusBarItem.name = "Agent Skill Lint";

  // Create per-folder file watchers for SKILL.md
  function registerFolderWatcher(folder: vscode.WorkspaceFolder): void {
    const pattern = new vscode.RelativePattern(folder, "**/SKILL.md");
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);
    watcher.onDidChange((uri) => lintFile(uri));
    watcher.onDidCreate((uri) => lintFile(uri));
    context.subscriptions.push(watcher);
  }

  if (vscode.workspace.workspaceFolders) {
    for (const folder of vscode.workspace.workspaceFolders) {
      registerFolderWatcher(folder);
    }
  }

  // Watch for workspace folders being added/removed
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders((e) => {
      for (const folder of e.added) {
        registerFolderWatcher(folder);
      }
    }),
  );

  // Lint on open
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (!isSkillMd(doc.uri)) return;
      const config = getConfig(vscode.workspace.getWorkspaceFolder(doc.uri)?.uri);
      if (config.enable) {
        lintFile(doc.uri);
      }
    }),
  );

  // Lint on save
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      const folderUri = vscode.workspace.getWorkspaceFolder(doc.uri)?.uri;
      const config = getConfig(folderUri);
      if (config.enable && config.runOnSave && isSkillMd(doc.uri)) {
        lintFile(doc.uri);
      }
    }),
  );

  // Command: Run Now
  context.subscriptions.push(
    vscode.commands.registerCommand("agentSkillLint.run", async (dirUri?: vscode.Uri) => {
      // If invoked with a directory URI argument, lint that directory
      if (dirUri && dirUri.scheme === "file") {
        await lintDirectory(dirUri.fsPath, undefined);
        return;
      }

      // If active editor has a SKILL.md, lint its skill root
      const editor = vscode.window.activeTextEditor;
      if (editor && isSkillMd(editor.document.uri)) {
        await lintFile(editor.document.uri);
        return;
      }

      // No active SKILL.md — fall back to workspace folder
      const folders = vscode.workspace.workspaceFolders;
      if (!folders || folders.length === 0) {
        vscode.window.showErrorMessage("Agent Skill Lint: No workspace folder open.");
        return;
      }

      let folder: vscode.WorkspaceFolder;
      if (folders.length === 1) {
        folder = folders[0];
      } else {
        const picked = await vscode.window.showWorkspaceFolderPick({
          placeHolder: "Select workspace folder to lint",
        });
        if (!picked) return;
        folder = picked;
      }

      await lintDirectory(folder.uri.fsPath, undefined);
    }),
  );

  // Command: Clear Diagnostics
  context.subscriptions.push(
    vscode.commands.registerCommand("agentSkillLint.clearDiagnostics", () => {
      clearAllCollections();
      statusBarItem.hide();
    }),
  );

  context.subscriptions.push(outputChannel, statusBarItem);

  // Lint any already-open SKILL.md files
  for (const doc of vscode.workspace.textDocuments) {
    if (isSkillMd(doc.uri)) {
      lintFile(doc.uri);
    }
  }
}

export function deactivate(): void {
  cancelAll();
  disposeAllCollections();
}

function isSkillMd(uri: vscode.Uri): boolean {
  return path.basename(uri.fsPath) === "SKILL.md";
}

async function lintFile(uri: vscode.Uri): Promise<void> {
  const folderUri = vscode.workspace.getWorkspaceFolder(uri)?.uri;
  const config = getConfig(folderUri);
  if (!config.enable) return;

  const skillRoot = resolveSkillRoot(uri.fsPath);
  await lintDirectory(skillRoot, uri.fsPath);
}

async function lintDirectory(
  skillRoot: string,
  triggerFilePath: string | undefined,
): Promise<void> {
  const folderUri = vscode.Uri.file(skillRoot);
  const config = getConfig(vscode.workspace.getWorkspaceFolder(folderUri)?.uri);

  statusBarItem.text = "$(sync~spin) Linting skills...";
  statusBarItem.show();

  try {
    const result = await runSkillsCheck(config, skillRoot);

    outputChannel.appendLine(
      `[${new Date().toISOString()}] Ran skillscheck on ${skillRoot} (exit ${result.exitCode})`,
    );
    if (result.stdout) outputChannel.appendLine(result.stdout);
    if (result.stderr) outputChannel.appendLine(`stderr: ${result.stderr}`);

    // skillscheck exits non-zero when it finds errors, but still writes
    // valid JSON to stdout. A true command failure is: non-zero exit with
    // no parseable JSON on stdout (e.g. command not found, Python crash).
    const parsed = parseSkillsCheckOutput(result.stdout);

    if (!parsed.ok) {
      // If stdout wasn't valid JSON, check if this is a command-level failure
      // (non-zero exit with meaningful stderr) vs a parse issue.
      if (result.exitCode !== null && result.exitCode !== 0 && result.stderr.trim()) {
        outputChannel.appendLine(`Command failed (exit ${result.exitCode}): ${result.stderr}`);
        const errMsg = `skillscheck failed (exit ${result.exitCode}): ${result.stderr.trim().split("\n")[0]}`;
        if (triggerFilePath) {
          applyParseError(
            skillRoot,
            triggerFilePath,
            `${errMsg} — see Output > Agent Skill Lint for details`,
          );
        } else {
          vscode.window.showErrorMessage(
            `Agent Skill Lint: ${errMsg}. See Output > Agent Skill Lint for details.`,
          );
        }
      } else {
        outputChannel.appendLine(`Parse error: ${parsed.error.error}`);
        if (triggerFilePath) {
          applyParseError(
            skillRoot,
            triggerFilePath,
            `skillscheck output could not be parsed — see Output > Agent Skill Lint for details`,
          );
        } else {
          vscode.window.showErrorMessage(
            `Agent Skill Lint: Could not parse skillscheck output. See Output > Agent Skill Lint for details.`,
          );
        }
      }
      statusBarItem.text = "$(error) Skill lint: error";
      return;
    }

    applyFindings(skillRoot, parsed.data.findings);

    const { errors, warnings } = parsed.data.summary;
    if (errors === 0 && warnings === 0) {
      statusBarItem.text = "$(check) Skills OK";
    } else {
      const parts: string[] = [];
      if (errors > 0) parts.push(`${errors} error${errors > 1 ? "s" : ""}`);
      if (warnings > 0) parts.push(`${warnings} warning${warnings > 1 ? "s" : ""}`);
      statusBarItem.text = `$(warning) Skills: ${parts.join(", ")}`;
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    outputChannel.appendLine(`Error running skillscheck: ${msg}`);

    if (err instanceof Error && (err as NodeJS.ErrnoException).code === "ENOENT") {
      vscode.window.showErrorMessage(
        `Agent Skill Lint: Could not find skillscheck. Install it with: pip install skillscheck (or install uv for zero-install via uvx).`,
      );
    } else {
      vscode.window.showErrorMessage(`Agent Skill Lint: Error running skillscheck — ${msg}`);
    }

    statusBarItem.text = "$(error) Skill lint failed";
  }
}
