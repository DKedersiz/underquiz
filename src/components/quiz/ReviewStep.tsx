"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Html } from "@/components/Html";
import type { EvaluationResult } from "@/lib/evaluation/types";
import { requestEvaluation } from "@/lib/quiz/evaluate";
import { scoreOpen } from "@/lib/quiz/scoring";
import type { OpenView } from "@/lib/quiz/types";
import { tr } from "@/messages/tr";
import { Badge, Button, Card } from "./ui";

type Props = {
  topicId: string;
  contentKey: string;
  question: OpenView;
  position: string;
  text: string;
  met?: string[];
  evaluation?: EvaluationResult; // set when the LLM graded this answer
  saved: boolean;
  isLast: boolean;
  onGraded: (result: EvaluationResult) => void;
  onSave: (met: string[]) => void;
  onNext: () => void;
};

// "grading": waiting for the LLM. The others are why the user marks the points instead.
type Mode = "grading" | "signedOut" | "rateLimited" | "unavailable";

export function ReviewStep(props: Props) {
  const { topicId, contentKey, question: q, position, text, met, evaluation, saved, isLast, onSave, onNext } = props;
  const t = tr.review;
  const [mode, setMode] = useState<Mode>("grading");
  const result = saved ? scoreOpen(q, met) : undefined;

  // Always calls the latest onGraded without making it a reason to send the request again.
  const onGraded = useEffectEvent(props.onGraded);

  useEffect(() => {
    if (saved) return;
    const controller = new AbortController();
    // Every request costs money. React Strict Mode mounts, unmounts and mounts again in
    // development; the cleanup clears the first timer, so only one request leaves.
    const timer = setTimeout(async () => {
      const reply = await requestEvaluation({ topicId, contentKey, questionId: q.id, answer: text }, controller.signal);
      if (controller.signal.aborted) return;
      if (reply.kind === "graded") onGraded(reply.result);
      else setMode(reply.kind);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [saved, topicId, contentKey, q.id, text]);

  const waiting = !saved && mode === "grading";
  const lead = evaluation ? t.gradedLead : waiting ? undefined : t.selfLead;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold">{t.title}</h2>
        <span className="text-sm text-muted">{position}</span>
      </div>
      {!saved && mode !== "grading" && (
        <p role="status" className="mt-3 rounded-xl bg-warn-soft p-4 text-sm text-warn">
          {t[mode]}
        </p>
      )}
      {lead && <p className="mt-2 text-muted">{lead}</p>}

      <details className="mt-6 rounded-xl border border-line bg-surface p-4">
        <summary className="cursor-pointer text-sm font-medium">
          {tr.quiz.level(q.level)} · {tr.results.showQuestion}
        </summary>
        <Html html={q.promptHtml} className="mt-3" />
      </details>

      <Card className="mt-4">
        <h3 className="text-sm font-medium text-muted">{t.yourAnswer}</h3>
        <p className="mt-2 whitespace-pre-wrap leading-relaxed">{text}</p>
      </Card>

      {waiting ? (
        <p role="status" className="mt-6 animate-pulse text-muted">
          {t.grading}
        </p>
      ) : evaluation ? (
        <Verdicts question={q} evaluation={evaluation} />
      ) : (
        <Checklist question={q} met={met} saved={saved} onSave={onSave} />
      )}

      {saved && (
        <>
          <div
            className={`mt-6 rounded-xl p-4 font-medium ${result?.passed ? "bg-good-soft text-good" : "bg-warn-soft text-warn"}`}
          >
            {result?.passed ? t.passed : t.failed}
          </div>
          <Card className="mt-4">
            <h3 className="text-sm font-medium text-muted">{t.modelAnswer}</h3>
            <Html html={q.modelAnswerHtml} className="mt-2" />
          </Card>
          <div className="mt-6 flex justify-end">
            <Button onClick={onNext}>{isLast ? t.toResults : t.next}</Button>
          </div>
        </>
      )}
    </div>
  );
}

// The LLM's verdicts: a quote from the answer for a met point, the reason for a missing one.
function Verdicts({ question: q, evaluation }: { question: OpenView; evaluation: EvaluationResult }) {
  const t = tr.review;
  const verdicts = new Map(evaluation.rubric.map((v) => [v.id, v]));
  const found = evaluation.misconceptions.filter((m) => m.hit);

  return (
    <>
      <section className="mt-6">
        <h3 className="mb-2 text-sm font-medium">{t.verdicts}</h3>
        <ul className="space-y-2">
          {q.rubric.map((r) => {
            const v = verdicts.get(r.id);
            return (
              <li key={r.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="mb-2 flex flex-wrap gap-2">
                  <Badge tone={v?.hit ? "good" : "warn"}>{v?.hit ? `✓ ${t.met}` : `✕ ${t.notMet}`}</Badge>
                  {r.required && <Badge>{t.required}</Badge>}
                </div>
                <Html html={r.html} inline />
                {v?.hit && v.quote ? (
                  <blockquote className="mt-2 border-l-2 border-line pl-3 text-sm text-muted">“{v.quote.trim()}”</blockquote>
                ) : (
                  <p className="mt-2 text-sm text-muted">{v?.reason ?? t.notGraded}</p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {found.length > 0 && (
        <section className="mt-6 rounded-xl bg-bad-soft p-4">
          <h3 className="text-sm font-medium text-bad">{t.misconceptions}</h3>
          <ul className="mt-2 space-y-3 text-sm leading-relaxed">
            {found.map((m) => (
              <li key={m.id}>
                {m.quote && <p className="text-muted">“{m.quote.trim()}”</p>}
                <p>{m.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// Self-assessment: the user marks the points their answer covers.
function Checklist({ question: q, met, saved, onSave }: Pick<Props, "question" | "met" | "saved" | "onSave">) {
  const t = tr.review;
  const [checked, setChecked] = useState<string[]>(met ?? []);

  const toggle = (id: string) =>
    setChecked((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  return (
    <>
      <fieldset className="mt-4 space-y-2" disabled={saved}>
        <legend className="mb-2 text-sm font-medium">{t.checklist}</legend>
        {q.rubric.map((r) => {
          const on = checked.includes(r.id);
          return (
            <label
              key={r.id}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                on ? "border-ink bg-ink/5" : "border-line bg-surface"
              } ${saved ? "cursor-default" : "hover:border-muted"}`}
            >
              <input type="checkbox" checked={on} onChange={() => toggle(r.id)} className="mt-1 size-4 accent-[var(--ink)]" />
              <span className="leading-relaxed">
                <Html html={r.html} inline />
                {r.required && (
                  <span className="ml-2 align-middle">
                    <Badge>{t.required}</Badge>
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>
      {!saved && (
        <div className="mt-6 flex justify-end">
          <Button onClick={() => onSave(checked)}>{t.save}</Button>
        </div>
      )}
    </>
  );
}
