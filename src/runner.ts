import { spawn, ChildProcess } from "child_process";
import { LintConfig } from "./config";

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
}

const inflightProcesses = new Map<string, ChildProcess>();
const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function cancelRun(skillRoot: string): void {
  const timer = debounceTimers.get(skillRoot);
  if (timer) {
    clearTimeout(timer);
    debounceTimers.delete(skillRoot);
  }
  const proc = inflightProcesses.get(skillRoot);
  if (proc && !proc.killed) {
    proc.kill();
    inflightProcesses.delete(skillRoot);
  }
}

export function cancelAll(): void {
  for (const key of [...inflightProcesses.keys()]) {
    cancelRun(key);
  }
}

/**
 * Resolve the command and args to invoke skillscheck.
 * If config.executable is set, use it directly.
 * Otherwise walk the fallback chain: uvx → pipx → bare skillscheck.
 */
function resolveCommand(config: LintConfig): {
  cmd: string;
  baseArgs: string[];
} | null {
  if (config.executable) {
    return { cmd: config.executable, baseArgs: [] };
  }
  // The fallback chain is tried at spawn time — we try uvx first,
  // and if it fails (ENOENT), the caller should retry with the next.
  return null;
}

const FALLBACK_CHAIN: { cmd: string; baseArgs: string[] }[] = [
  { cmd: "uvx", baseArgs: ["skillscheck"] },
  { cmd: "pipx", baseArgs: ["run", "skillscheck"] },
  { cmd: "skillscheck", baseArgs: [] },
];

function buildArgs(baseArgs: string[], config: LintConfig, skillRoot: string): string[] {
  const args = [...baseArgs, "--format", "json"];
  if (config.strict) args.push("--strict");
  if (config.checks) args.push("--check", config.checks);
  if (config.agents) args.push("--agents", config.agents);
  args.push(skillRoot);
  return args;
}

function spawnAndCollect(cmd: string, args: string[], skillRoot: string): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { cwd: skillRoot });
    inflightProcesses.set(skillRoot, proc);

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (data: Buffer) => {
      stdout += data.toString();
    });
    proc.stderr.on("data", (data: Buffer) => {
      stderr += data.toString();
    });

    proc.on("error", (err: NodeJS.ErrnoException) => {
      inflightProcesses.delete(skillRoot);
      reject(err);
    });

    proc.on("close", (code) => {
      inflightProcesses.delete(skillRoot);
      resolve({ stdout, stderr, exitCode: code });
    });
  });
}

async function runWithFallback(
  chain: { cmd: string; baseArgs: string[] }[],
  config: LintConfig,
  skillRoot: string,
): Promise<RunResult> {
  for (let i = 0; i < chain.length; i++) {
    const { cmd, baseArgs } = chain[i];
    const args = buildArgs(baseArgs, config, skillRoot);
    try {
      return await spawnAndCollect(cmd, args, skillRoot);
    } catch (err: unknown) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code === "ENOENT" && i < chain.length - 1) {
        continue;
      }
      throw err;
    }
  }
  throw new Error("No skillscheck executable found");
}

export function runSkillsCheck(
  config: LintConfig,
  skillRoot: string,
  debounceMs = 500,
): Promise<RunResult> {
  cancelRun(skillRoot);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(async () => {
      debounceTimers.delete(skillRoot);
      try {
        const resolved = resolveCommand(config);
        let result: RunResult;
        if (resolved) {
          const args = buildArgs(resolved.baseArgs, config, skillRoot);
          result = await spawnAndCollect(resolved.cmd, args, skillRoot);
        } else {
          result = await runWithFallback(FALLBACK_CHAIN, config, skillRoot);
        }
        resolve(result);
      } catch (err) {
        reject(err);
      }
    }, debounceMs);

    debounceTimers.set(skillRoot, timer);
  });
}
