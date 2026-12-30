import { GeminiEvaluator } from "./gemini";
import { Evaluator } from "./types";

const MODEL = "gemini-3.5-flash-lite";

export function createEvaluator(): Evaluator {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set.");

  return new GeminiEvaluator(apiKey, MODEL);
}