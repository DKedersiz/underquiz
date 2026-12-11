import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { listWrongOptions, saveResult, type NewAnswer } from "@/db/results";
import { usersTable } from "@/db/schema";
import { countMisconceptions } from "./misconceptions";

// Gerçek test veritabanıyla çalışır: sorgu (listWrongOptions) ve sayma birlikte denenir.
describe("yanılgılar", () => {
  let userId: string;

  const wrong = (questionId: string, optionId: string): NewAnswer => ({ questionId, questionType: "mc", optionId, credit: 0 });
  const right = (questionId: string, optionId: string): NewAnswer => ({ questionId, questionType: "mc", optionId, credit: 1 });

  function measure(day: number, answers: NewAnswer[], { user = userId, topicId = "java-oop" } = {}) {
    return saveResult(
      { topicId, contentKey: "v1", level: 1, levelScores: [], subtopicScores: [], completedAt: new Date(2026, 11, day) },
      answers,
      user,
    );
  }

  async function newUser(githubId: number) {
    const [user] = await getDb().insert(usersTable).values({ githubId }).returning({ id: usersTable.id });
    return user.id;
  }

  beforeEach(async () => {
    await getDb().delete(usersTable);
    userId = await newUser(1);
  });

  it("iki kez yapılıp son ölçümde düzeltilen yanılgı listede çıkmaz", async () => {
    await measure(1, [wrong("q1", "b")]);
    await measure(2, [wrong("q1", "b")]);
    const last = await measure(3, [right("q1", "a")]);

    const rows = await listWrongOptions(userId, "java-oop");

    expect(rows).toHaveLength(2);
    expect(countMisconceptions(rows, last)).toEqual([]);
  });

  it("son ölçümdeki yanlış şıkkı, eski ölçümlerdekilerle birlikte sayar", async () => {
    await measure(1, [wrong("q1", "b"), wrong("q2", "d"), wrong("q3", "b")]);
    const last = await measure(2, [wrong("q1", "b"), wrong("q2", "a")]);

    const rows = await listWrongOptions(userId, "java-oop");

    // q2'de iki farklı yanlış şık var: yalnız sonuncusu sayılır. q3'ün b'si q1'in b'sine karışmaz.
    expect(countMisconceptions(rows, last).sort((x, y) => x.questionId.localeCompare(y.questionId))).toEqual([
      { questionId: "q1", optionId: "b", count: 2 },
      { questionId: "q2", optionId: "a", count: 1 },
    ]);
  });

  it("doğru cevap, 'emin değilim' ve açık uçlu cevap yanlış şık sayılmaz", async () => {
    await measure(1, [
      right("q1", "a"),
      wrong("q2", "unsure"),
      { questionId: "q3", questionType: "open", openAnswer: { text: "bilmiyorum" }, credit: 0 },
      wrong("q4", "c"),
    ]);

    const rows = await listWrongOptions(userId, "java-oop");

    expect(rows.map((r) => r.questionId)).toEqual(["q4"]);
  });

  it("başka kullanıcının ve başka konunun cevapları gelmez", async () => {
    await measure(1, [wrong("q1", "b")], { user: await newUser(2) });
    await measure(1, [wrong("q1", "b")], { topicId: "sql" });

    expect(await listWrongOptions(userId, "java-oop")).toEqual([]);
  });
});
