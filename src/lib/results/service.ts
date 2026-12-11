import "server-only";
import { z } from "zod";
import type { TopicResult } from "@/lib/quiz/scoring";
import { getResultForUser, listResultsForUser, listWrongOptions } from "@/db/results";
import { loadQuestions, loadTopics } from "@/lib/content/load";
import { renderInline } from "@/lib/content/markdown";
import type { Topic } from "@/lib/content/schema";
import { countMisconceptions } from "./misconceptions";

export type ResultListItem = { id: string; topicId: string; topicTitle: string; level: TopicResult["level"]; completedAt: Date };
export type ResultDetail = ResultListItem & {
    levels: TopicResult["levels"];
    subtopics: { id: string; title: string; earned: number; max: number }[];
}
export type ProgressPoint = { resultId: string; level: TopicResult["level"]; completedAt: Date};
export type TopicProgress = { topicId: string; topicTitle: string; points: ProgressPoint[]}

async function topicIndex(): Promise<Map<string, Topic>> {
    const topics = await loadTopics();
    return new Map(topics.map((t) : [string, Topic] => [t.id, t]));
}

export async function getMyProgress (userId: string): Promise<TopicProgress[]>  {
    const results = await listResultsForUser(userId);
    const oldestFirst = results.toReversed();
    const byTopic = new Map<string, ProgressPoint[]>();

    for (const r of oldestFirst) {
        let points = byTopic.get(r.topicId);

        if (!points) {
            points = [];
            byTopic.set(r.topicId, points);
        }
        points.push({resultId: r.id, level: r.level, completedAt: r.completedAt});
    }
    
    const index = await topicIndex();

    return [...byTopic].map(([topicId, points]) => ({
        topicId,
        topicTitle: index.get(topicId)?.title.tr ?? topicId,
        points,
    })).sort((a,b) => a.topicTitle.localeCompare(b.topicTitle, "tr"));
}

export async function getMyResult (id: string, userId: string): Promise<ResultDetail | null> {
    if (!z.uuid().safeParse(id).success) {
        return null;
    }

    const userResult = await getResultForUser(id, userId);

    if (!userResult) {
        return null;
    }

    const index = await topicIndex();
    const topic = index.get(userResult.topicId);

    return {
        id: userResult.id,
        topicId: userResult.topicId,
        topicTitle: topic?.title.tr ?? userResult.topicId,
        level: userResult.level,
        completedAt: userResult.completedAt,
        levels: userResult.levelScores,
        subtopics: userResult.subtopicScores.map((s) => ({id: s.id, title: topic?.subtopics.find((sub) => sub.id === s.id)?.title.tr ?? s.id, earned: s.earned, max: s.max}))
    }
}

export async function listMyResults (userId: string): Promise<ResultListItem[]> {
    const index = await topicIndex();
    const results = await listResultsForUser(userId);

    return results.map((r) => ({
        id: r.id,
        topicId: r.topicId,
        topicTitle: index.get(r.topicId)?.title.tr ?? r.topicId,
        level: r.level,
        completedAt: r.completedAt,
    }));
}

export function pickTopic (progress: TopicProgress[], topic: string | string[] | undefined): TopicProgress | null {

    if (topic === undefined) {
        return progress[0];
    }

    const found = progress.find((t) => t.topicId === topic);

    return found ?? null;
}

export async function getMyMisconceptions(userId: string, topic: TopicProgress) {
  const last = topic.points[topic.points.length - 1];   // son ölçüm

  const rows = await listWrongOptions(userId, topic.topicId);      // 1) yanlış şıkları DB'den al
  const counted = countMisconceptions(rows, last.resultId);         // 2) say

  // İçerikten kaldırılmış konunun soru dosyaları yoktur.
  if (!(await topicIndex()).has(topic.topicId)) {
    return [];
  }
  const questions = await loadQuestions(topic.topicId);

  const found = counted.flatMap((m) => {
    const question = questions.find((q) => q.id === m.questionId);
    if (question?.type !== "mc") {
      return [];
    }
    const text = question.options.find((o) => o.id === m.optionId)?.misconception?.tr;
    return text ? [{ questionId: m.questionId, text, count: m.count }] : [];
  });

  // En sık yapılan yanılgı üstte. Metinlerdeki `kod` parçaları HTML'e çevrilir.
  found.sort((a, b) => b.count - a.count || a.questionId.localeCompare(b.questionId));
  return Promise.all(
    found.map(async (m) => ({ questionId: m.questionId, count: m.count, html: await renderInline(m.text) })),
  );
}
