import { getCurrentSession } from "@/lib/auth/current";
import { loadQuestions, loadTopicView } from "@/lib/content/load";
import { reserveBudget, settleBudget } from "@/lib/evaluation/budget";
import { createEvaluator } from "@/lib/evaluation/evaluator";
import { toEvaluationInput } from "@/lib/evaluation/input";
import { rateLimit } from "@/lib/evaluation/rate-limit";
import { evaluateAnswerSchema } from "@/lib/quiz/submit";

export async function POST(request: Request) {
  const { user } = await getCurrentSession();

  if (!user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = evaluateAnswerSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }

  const { topicId, contentKey, questionId } = parsed.data;
  const view = await loadTopicView(topicId);

  if (!view) {
    return Response.json({ error: "topic_not_found" }, { status: 404 });
  }

  if (view.contentKey !== contentKey) {
    return Response.json({ error: "content_version_mismatch" }, { status: 409 });
  }

  const question = view.questions.find((q) => q.id === questionId);

  if (!question) {
    return Response.json({ error: "question_not_found" }, { status: 400 });
  }

  if (question.type !== "open") {
    return Response.json({ error: "question_not_open" }, { status: 400 });
  }

  const rawQuestions = await loadQuestions(topicId);
  const rawQuestion = rawQuestions.find((r) => r.id === questionId);

  if (!rawQuestion || rawQuestion.type !== "open") {
    throw new Error(`Raw question ${questionId} is missing or not open`);
  }

  const rateLimitStatus = await rateLimit(user.id);

  if (rateLimitStatus === "limited") {
    return Response.json({ error: "rate_limited" }, { status: 429 });
  } else if (rateLimitStatus === "unavailable") {
    return Response.json({ error: "evaluation_unavailable" }, { status: 503 });
  }

  const reservation = await reserveBudget();

  if (reservation.status !== "reserved") {
    return Response.json({ error: "evaluation_unavailable" }, { status: 503 });
  }

  const input = toEvaluationInput(rawQuestion, parsed.data.answer);
  const outcome = await createEvaluator().evaluate(input);

  // A timed-out call is still billed but its cost is unknown: keep the reservation.
  const costUnknown = !outcome.ok && outcome.reason === "timeout";

  if (!costUnknown) {
    await settleBudget(reservation.key, outcome.cost);
  }

  if (!outcome.ok) {
    return Response.json({ error: "evaluation_unavailable" }, { status: 503 });
  }

  return Response.json(outcome.result);
}
