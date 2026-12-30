import { spawn } from "node:child_process";
import path from "node:path";
import { PROGRESS_PREFIX } from "./progress";

export type Spawn = (
  stdin: string,
  onStderrLine?: (line: string) => void
) => Promise<{ code: number; stdout: string; stderr: string }>;

/** Runs one of the Python agents under agents/: JSON in on stdin, JSON out on stdout, progress on stderr. */
export const agentRunner = (folder: string, module: string, minutes: number, args: string[] = [], env: Record<string, string> = {}): Spawn => (stdin, onStderrLine) =>
  new Promise((resolve, reject) => {
    const cwd = path.join(process.cwd(), "agents", folder);
    const python = path.join(cwd, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
    const child = spawn(python, ["-m", module, ...args], {
      cwd,
      env: { ...process.env, PYTHONUTF8: "1", ...env },
      timeout: minutes * 60_000,
    });
    let stdout = "";
    let stderr = "";
    let partial = "";
    child.stdout.setEncoding("utf8").on("data", (text) => (stdout += text));
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      stderr += text;
      const lines = (partial + text).split(/\r?\n/);
      partial = lines.pop() ?? "";
      lines.forEach((line) => onStderrLine?.(line));
    });
    child.on("error", (error) =>
      reject(new Error(`Could not start the research agent (${error.message}). Set up agents/${folder}/.venv first.`))
    );
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
    child.stdin.end(stdin);
  });

/** What an agent that stopped said about it, without its progress lines. */
export function failure(stderr: string, code: number): string {
  const message = stderr
    .split(/\r?\n/)
    .filter((line) => !line.startsWith(PROGRESS_PREFIX))
    .join("\n")
    .trim();
  return message.slice(-2000) || `The research agent stopped with code ${code}.`;
}
