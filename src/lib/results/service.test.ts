import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/db/results", () => ({
  getResultForUser: vi.fn(),
  listResultsForUser: vi.fn(),
}));

vi.mock("@/lib/content/load", () => ({
  loadTopics: vi.fn(),
}));

import { getResultForUser, listResultsForUser } from "@/db/results";
import { loadTopics } from "@/lib/content/load";
import { getMyResult, listMyResults } from "./service";

type TopicsList = Awaited<ReturnType<typeof loadTopics>>;
type UserResultRow = NonNullable<Awaited<ReturnType<typeof getResultForUser>>>;
type UserResultListRow = Awaited<ReturnType<typeof listResultsForUser>>[number];

describe("Results Service", () => {
  const validId = "11111111-1111-4111-8111-111111111111";
  const userId = "user-123";
  const completedAt = new Date("2026-12-09T10:00:00Z");

  const mockTopics = [
    {
      id: "java-oop",
      title: { tr: "Java Nesne Yönelimli Programlama", en: "Java OOP" },
      subtopics: [
        { id: "inheritance", title: { tr: "Kalıtım", en: "Inheritance" } },
        { id: "polymorphism", title: { tr: "Çok Biçimlilik", en: "Polymorphism" } },
      ],
    },
  ] as unknown as TopicsList;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadTopics).mockResolvedValue(mockTopics);
  });

  describe("getMyResult", () => {
    it('"abc" gibi uuid olmayan bir id gelince veritabanına gitmeden null döner', async () => {
      const result = await getMyResult("abc", userId);

      expect(result).toBeNull();
      expect(getResultForUser).not.toHaveBeenCalled();
      expect(loadTopics).not.toHaveBeenCalled();
    });

    it("alt katman null döndüğünde userId'yi doğru iletir ve null döner", async () => {
      vi.mocked(getResultForUser).mockResolvedValue(null);

      const result = await getMyResult(validId, "baska-kullanici-id");

      expect(getResultForUser).toHaveBeenCalledWith(validId, "baska-kullanici-id");
      expect(result).toBeNull();
      expect(loadTopics).not.toHaveBeenCalled();
    });

    it("kayıt bulunduğunda konu ve alt konu başlıklarını eşleştirip döner", async () => {
      const dbRow: UserResultRow = {
        id: validId,
        topicId: "java-oop",
        level: 2,
        completedAt,
        levelScores: [
          { level: 1, earned: 100, max: 100, passed: true },
          { level: 2, earned: 80, max: 100, passed: true },
        ],
        subtopicScores: [
          { id: "inheritance", earned: 40, max: 50 },
          { id: "silinmis-alt-konu", earned: 30, max: 50 },
        ],
        answers: [],
      };

      vi.mocked(getResultForUser).mockResolvedValue(dbRow);

      const result = await getMyResult(validId, userId);

      expect(getResultForUser).toHaveBeenCalledWith(validId, userId);
      expect(loadTopics).toHaveBeenCalledOnce();
      expect(result).toEqual({
        id: validId,
        topicId: "java-oop",
        topicTitle: "Java Nesne Yönelimli Programlama",
        level: 2,
        completedAt,
        levels: [
          { level: 1, earned: 100, max: 100, passed: true },
          { level: 2, earned: 80, max: 100, passed: true },
        ],
        subtopics: [
          { id: "inheritance", title: "Kalıtım", earned: 40, max: 50 },
          { id: "silinmis-alt-konu", title: "silinmis-alt-konu", earned: 30, max: 50 },
        ],
      });
    });

    it("topicIndex içinde bulunmayan bir topicId varsa fallback olarak ham topicId döner", async () => {
      const dbRow: UserResultRow = {
        id: validId,
        topicId: "arsivlenmis-konu",
        level: 1,
        completedAt,
        levelScores: [{ level: 1, earned: 90, max: 100, passed: true }],
        subtopicScores: [],
        answers: [],
      };

      vi.mocked(getResultForUser).mockResolvedValue(dbRow);

      const result = await getMyResult(validId, userId);

      expect(result?.topicTitle).toBe("arsivlenmis-konu");
    });
  });

  describe("listMyResults", () => {
    it("kullanıcının sonuçlarını Türkçe konu başlıklarıyla dönüştürür", async () => {
      const dbRows: UserResultListRow[] = [
        {
          id: validId,
          topicId: "java-oop",
          level: 2,
          completedAt,
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          topicId: "bilinmeyen-konu",
          level: 0,
          completedAt,
        },
      ];

      vi.mocked(listResultsForUser).mockResolvedValue(dbRows);

      const results = await listMyResults(userId);

      expect(listResultsForUser).toHaveBeenCalledWith(userId);
      expect(results).toEqual([
        {
          id: validId,
          topicId: "java-oop",
          topicTitle: "Java Nesne Yönelimli Programlama",
          level: 2,
          completedAt,
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          topicId: "bilinmeyen-konu",
          topicTitle: "bilinmeyen-konu",
          level: 0,
          completedAt,
        },
      ]);
    });

    it("kullanıcının hiç sonucu yoksa boş dizi döner", async () => {
      vi.mocked(listResultsForUser).mockResolvedValue([]);

      const results = await listMyResults(userId);

      expect(results).toEqual([]);
    });
  });
});