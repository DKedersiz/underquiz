import { z } from "zod";

const safeString = z.string().refine(
    (val) => !val.includes("\u0000"),
    { message: "Text cannot contain invalid character."}
);

const mcAnswerSchema = z.object({
    type: z.literal("mc"),
    optionId: safeString.min(1),
})

const openAnswerSchema = z.object({
    type: z.literal("open"),
    text: safeString.max(1500),
    met: z.array(safeString).optional(),
})

const answerSchema = z.discriminatedUnion("type", [mcAnswerSchema, openAnswerSchema]);
    
export const submitResultsSchema = z.object({
  topicId: safeString.min(1),
  contentKey: safeString.min(1),
  answers: z.record(safeString.min(1), answerSchema).refine((a) => Object.keys(a).length > 0, { message: "At least one answer is required" })
});

export const evaluateAnswerSchema = z.object({
    topicId: safeString.min(1),
    contentKey: safeString.min(1),
    questionId: safeString.min(1),
    answer: safeString.max(1500).trim().min(1)
});

