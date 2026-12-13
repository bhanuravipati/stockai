/** Writes the AI-answered questions for the Python agent. Run: npx tsx scripts/export-questions.ts */
import { writeFileSync } from "node:fs";
import { QUESTIONS } from "../lib/sentiment/questions";

const ai = QUESTIONS.filter((q) => q.pillar !== "reality");
writeFileSync("agents/sentiment/sentiment_agent/questions.json", JSON.stringify(ai, null, 2) + "\n");
console.log(`Wrote ${ai.length} questions.`);
