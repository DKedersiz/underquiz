type WrongOption = { resultId: string; questionId: string; optionId: string | null };

export function countMisconceptions(rows: WrongOption[], lastResultId: string) {
  const inLast = rows.filter((r) => r.resultId === lastResultId);     

  return inLast.map((r) => ({
    questionId: r.questionId,
    optionId: r.optionId,
    count: rows.filter((x) => x.questionId === r.questionId && x.optionId === r.optionId).length,   
  }));
}