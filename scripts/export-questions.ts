/** Writes the core list and packs for the Python agent. Run: npx tsx scripts/export-questions.ts */
import { writeFileSync } from "node:fs";
import { PACKS, QUESTIONS } from "../lib/sentiment/questions";

const catalog = { core: QUESTIONS, packs: PACKS };
writeFileSync("agents/sentiment/sentiment_agent/questions.json", JSON.stringify(catalog, null, 2) + "\n");
console.log(`Wrote ${QUESTIONS.length} core questions and ${Object.keys(PACKS).length} packs.`);
