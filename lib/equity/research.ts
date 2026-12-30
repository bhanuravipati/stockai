/** Equity research, done by the Python agents in agents/equity. The report is checked here before anything uses it. */
import { agentRunner, failure, type Spawn } from "@/lib/agents/run-agent";
import { parseStep, type ResearchStep } from "./progress";
import { parseEquityReport, type EquityReport } from "./types";

export type ResearchReport = EquityReport;
export type { ResearchScore, ScoreCategory, Citation } from "./types";

/** Throws when this is not a whole, well-formed report. */
export const parseReport = parseEquityReport;

export interface ResearchInput {
  symbol: string;
  name: string;
  exchange: string;
  sector: string | null;
  industry: string | null;
  today: string;
  /** The folder of the person's own PDFs for this company, inside the documents folder. Omitted when there are none. */
  docsDir?: string;
}

const runAgent = (env?: Record<string, string>) => agentRunner("equity", "equity_agent", 30, [], env);

export async function runEquityResearch(
  input: ResearchInput,
  { docsRoot, run = runAgent(docsRoot ? { EQUITY_DOCS_DIR: docsRoot } : {}), onProgress }: {
    /** The only documents this run may read. */
    docsRoot?: string;
    run?: Spawn;
    onProgress?: (step: ResearchStep, state: "working" | "done") => void;
  } = {}
): Promise<ResearchReport> {
  const { code, stdout, stderr } = await run(JSON.stringify(input), (line) => {
    const progress = parseStep(line);
    if (progress) onProgress?.(progress.step, progress.state);
  });
  if (code !== 0) throw new Error(failure(stderr, code));

  let report: ResearchReport;
  try {
    report = parseReport(JSON.parse(stdout));
  } catch (error) {
    throw new Error(`The research agent returned unreadable output: ${error instanceof Error ? error.message.slice(0, 500) : error}`);
  }
  if (report.symbol !== input.symbol) throw new Error(`The research agent returned a report about ${report.symbol}, not ${input.symbol}.`);
  return report;
}
