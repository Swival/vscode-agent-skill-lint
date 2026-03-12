import * as vscode from "vscode";

export interface LintConfig {
  enable: boolean;
  strict: boolean;
  runOnSave: boolean;
  checks: string;
  agents: string;
  executable: string;
}

export function getConfig(scope?: vscode.Uri): LintConfig {
  const cfg = vscode.workspace.getConfiguration("agentSkillLint", scope);
  return {
    enable: cfg.get<boolean>("enable", true),
    strict: cfg.get<boolean>("strict", false),
    runOnSave: cfg.get<boolean>("runOnSave", true),
    checks: cfg.get<string>("checks", ""),
    agents: cfg.get<string>("agents", ""),
    executable: cfg.get<string>("executable", ""),
  };
}
