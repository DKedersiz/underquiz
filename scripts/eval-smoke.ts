// Smoke test for the LLM evaluator: grades one answer from eval/open-answers.yaml with Gemini
// and prints the model's verdicts next to the labels. Not the agreement script (that one runs
// the whole set); this only shows that the wiring works and what the output looks like.
//
//   npx tsx scripts/eval-smoke.ts [answer-id]     e.g. lazy-initialization.a2
//
// Needs GEMINI_API_KEY in .env.local. GEMINI_MODEL overrides the default model.
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { questionSchema } from "../src/lib/content/schema";
import { GeminiEvaluator } from "../src/lib/evaluation/gemini";
import type { EvaluationInput, ItemVerdict } from "../src/lib/evaluation/types";

type Entry = {
  id: string;
  source: string;
  answer: string;
  labels: Record<string, boolean>;
  misconceptions: Record<string, boolean>;
};

function show(verdicts: ItemVerdict[], labels: Record<string, boolean>) {
  for (const v of verdicts) {
    const label = labels[v.id];
    const mark = label === v.hit ? "  " : "≠ ";
    console.log(`${mark}${v.id}  model=${v.hit}  label=${label}  ${v.reason}`);
    if (v.quote) console.log(`      "${v.quote}"`);
  }
}

async function main() {
  process.loadEnvFile(".env.local");
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing from .env.local");
  const model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";

  const answerId = process.argv[2] ?? "lazy-initialization.a2";
  const set = parse(readFileSync("eval/open-answers.yaml", "utf8")) as Entry[];
  const entry = set.find((e) => e.id === answerId);
  if (!entry) throw new Error(`No answer ${answerId} in eval/open-answers.yaml`);

  const question = questionSchema.parse(parse(readFileSync(entry.source, "utf8")));
  if (question.type !== "open") throw new Error(`${entry.source} is not an open question`);

  const input: EvaluationInput = {
    question: question.prompt.tr,
    answer: entry.answer,
    rubric: question.rubric.map((r) => ({ id: r.id, text: r.point.tr })),
    misconceptions: question.misconceptions.map((m) => ({ id: m.id, text: m.text.tr })),
  };

  const started = Date.now();
  const outcome = await new GeminiEvaluator(apiKey, model).evaluate(input);
  console.log(`${answerId} · ${model} · ${Date.now() - started} ms`);

  if (!outcome.ok) {
    console.log(`FAILED: ${outcome.reason}`);
    process.exitCode = 1;
    return;
  }
  console.log("Rubric:");
  show(outcome.result.rubric, entry.labels);
  console.log("Misconceptions:");
  show(outcome.result.misconceptions, entry.misconceptions);
}

void main();
