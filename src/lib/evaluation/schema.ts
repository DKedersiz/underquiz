import { z } from "zod";

export const itemVerdictSchema = z
  .object({
    id: z.string(),
    hit: z.boolean(),
    reason: z.string(),
    quote: z.string().optional(),          // isteğe bağlı alan
  })
  .refine((v) => !v.hit || Boolean(v.quote?.trim()), {  // hit true ise quote dolu olmalı
    message: "quote is required when hit is true",
    path: ["quote"],
  });

export const evaluationResultSchema = z.object({
  rubric: z.array(itemVerdictSchema),
  misconceptions: z.array(itemVerdictSchema),
});