import { OpenQuestion } from "../content/schema";
import { EvaluationInput } from "./types";

export function toEvaluationInput(question: OpenQuestion, answer: string): EvaluationInput {


    return {
        question: question.prompt.tr,
        answer: answer,
        rubric: question.rubric.map((r) => ({ id: r.id, text: r.point.tr})),
        misconceptions: question.misconceptions.map((m) => ({ id: m.id, text: m.text.tr})),
    };
}