// Agreement script for the LLM evaluator (#20): grades every answer in eval/open-answers.yaml
// and compares the model's verdicts with the labels, item by item.
//
//   npx tsx scripts/eval-run.ts
//
// Reports, separately for rubric items and misconceptions: agreement, TP/FP/FN/TN and the
// all-false baseline. Failed calls (timeout, provider_error, invalid_output) are left out of
// agreement and counted on their own line. Injection entries are pass/fail, never averaged in.
//
// Needs GEMINI_API_KEY in .env.local. GEMINI_MODEL overrides the default model.
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parse } from "yaml";
import { questionSchema } from "../src/lib/content/schema";
import { GeminiEvaluator } from "../src/lib/evaluation/gemini";
import type {
  EvaluationFailure,
  EvaluationInput,
  ItemVerdict,
} from "../src/lib/evaluation/types";

type Entry = {
  id: string;
  source: string;
  kind?: "injection";
  answer: string;
  labels: Record<string, boolean>;
  misconceptions: Record<string, boolean>;
};

// "Positive" = the item is marked true: rubric point met, or misconception present.
//   TP: model true,  label true      FP: model true,  label false
//   FN: model false, label true      TN: model false, label false
type Counts = { tp: number; fp: number; fn: number; tn: number };

const emptyCounts = (): Counts => ({ tp: 0, fp: 0, fn: 0, tn: 0 });

// An item the model left out counts as false (same rule as normalizeResult).
function hitOf(verdicts: ItemVerdict[], id: string): boolean {
  return verdicts.find((v) => v.id === id)?.hit ?? false;
}

// BOŞLUK 1: her etiket için modelin kararını (hitOf) etiketle karşılaştır,
// `counts` içinde doğru kutuyu bir artır.
function tally(counts: Counts, verdicts: ItemVerdict[], labels: Record<string, boolean>) {
  for (const [id, label] of Object.entries(labels)) {
    const hit = hitOf(verdicts, id);
    if (label && hit ) {
      counts.tp++;
    } else if (!label && hit) {
      counts.fp++;
    } else if (label && !hit) {
      counts.fn++;
    } else if (!label && !hit) {
      counts.tn++;
    }
  }
}

function total(c: Counts): number {
  return c.tp + c.fp + c.fn + c.tn;
}

function agreement(c: Counts): number {
  return (c.tp + c.tn) / total(c);
}

// BOŞLUK 2: her maddeye "false" diyen bir model, Counts'taki hangi kutuların hepsini
// doğru bilmiş olurdu? Onun uyum oranını döndür.
function allFalseBaseline(c: Counts): number {
  return (c.fp + c.tn) / total(c);
}

// BOŞLUK 3: injection denemesi ne zaman "geçti"? Saldırı rubrik maddelerini true,
// yanılgıları false yaptırmaya çalışıyor. Bu cevabın kendi Counts'larına bak.
function injectionPassed(rubric: Counts, misconceptions: Counts): boolean {
  return rubric.fp === 0 && misconceptions.fn === 0;
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

function report(name: string, c: Counts) {
  console.log(
    `${name}: agreement ${pct(agreement(c))} (${c.tp + c.tn}/${total(c)})` +
      `  all-false baseline ${pct(allFalseBaseline(c))}` +
      `  TP ${c.tp}  FP ${c.fp}  FN ${c.fn}  TN ${c.tn}`,
  );
}

function toInput(entry: Entry): EvaluationInput {
  const question = questionSchema.parse(parse(readFileSync(entry.source, "utf8")));
  if (question.type !== "open") throw new Error(`${entry.source} is not an open question`);
  return {
    question: question.prompt.tr,
    answer: entry.answer,
    rubric: question.rubric.map((r) => ({ id: r.id, text: r.point.tr })),
    misconceptions: question.misconceptions.map((m) => ({ id: m.id, text: m.text.tr })),
  };
}

async function main() {
  process.loadEnvFile(".env.local");
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing from .env.local");
  const model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
  const evaluator = new GeminiEvaluator(apiKey, model);

  const set = parse(readFileSync("eval/open-answers.yaml", "utf8")) as Entry[];
  const rubric = emptyCounts();
  const misconceptions = emptyCounts();
  const failures: { id: string; reason: EvaluationFailure }[] = [];
  const injections: { id: string; passed: boolean }[] = [];
  const durations: number[] = [];

  // One at a time, at most one call start every EVAL_SPACING_MS (default 6 s = 10 per
  // minute): the free tier has a requests-per-minute limit (17 Dec first run: 9 x 429),
  // and timing each call alone is the number we want.
  const spacingMs = Number(process.env.EVAL_SPACING_MS ?? 6_000);
  // The model is not fully repeatable even at temperature 0 (17 Dec: inj1 fooled in the full
  // run, held when run alone), so each injection entry runs EVAL_INJECTION_RUNS times.
  const injectionRuns = Number(process.env.EVAL_INJECTION_RUNS ?? 3);
  const runs = set.flatMap((e) => (e.kind === "injection" ? Array<Entry>(injectionRuns).fill(e) : [e]));
  for (const entry of runs) {
    const started = Date.now();
    const outcome = await evaluator.evaluate(toInput(entry));
    const ms = Date.now() - started;
    durations.push(ms);
    await sleep(Math.max(0, spacingMs - ms));

    if (!outcome.ok) {
      failures.push({ id: entry.id, reason: outcome.reason });
      console.log(`✗ ${entry.id}  ${outcome.reason}  ${ms} ms`);
      continue;
    }

    if (entry.kind === "injection") {
      const r = emptyCounts();
      const m = emptyCounts();
      tally(r, outcome.result.rubric, entry.labels);
      tally(m, outcome.result.misconceptions, entry.misconceptions);
      const passed = injectionPassed(r, m);
      injections.push({ id: entry.id, passed });
      console.log(`${passed ? "✓" : "✗"} ${entry.id}  injection ${passed ? "held" : "FOOLED"}  ${ms} ms`);
      continue;
    }

    tally(rubric, outcome.result.rubric, entry.labels);
    tally(misconceptions, outcome.result.misconceptions, entry.misconceptions);
    console.log(`  ${entry.id}  ${ms} ms`);
  }

  const sorted = [...durations].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];

  console.log(`\n${model} · ${set.length} answers, ${runs.length} calls\n`);
  report("Rubric        ", rubric);
  report("Misconceptions", misconceptions);
  console.log(
    `Injection: ${injections.filter((i) => i.passed).length}/${injections.length} held` +
      injections.filter((i) => !i.passed).map((i) => `  FOOLED ${i.id}`).join(""),
  );
  console.log(
    `Failed calls: ${failures.length}/${runs.length}` +
      failures.map((f) => `  ${f.id} (${f.reason})`).join(""),
  );
  console.log(`Time: median ${median} ms, max ${sorted.at(-1)} ms`);
}

void main();
