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
import { getMyProgress, getMyResult, listMyResults, pickTopic, type TopicProgress } from "./service";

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
    {
      id: "sql",
      title: { tr: "SQL ve İlişkisel Veritabanları", en: "SQL & Relational Databases" },
      subtopics: [],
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

  describe("getMyProgress", () => {
    const dec1 = new Date("2026-12-01T10:00:00Z");
    const dec3 = new Date("2026-12-03T10:00:00Z");
    const dec8 = new Date("2026-12-08T10:00:00Z");
    const dec9 = new Date("2026-12-09T10:00:00Z");

    const id1 = "11111111-1111-4111-8111-111111111111";
    const id2 = "22222222-2222-4222-8222-222222222222";
    const id3 = "33333333-3333-4333-8333-333333333333";
    const id4 = "44444444-4444-4444-8444-444444444444";

    it("sonuç yoksa boş dizi döner", async () => {
      vi.mocked(listResultsForUser).mockResolvedValue([]);

      const progress = await getMyProgress(userId);

      expect(listResultsForUser).toHaveBeenCalledWith(userId);
      expect(progress).toEqual([]);
    });

    it("tek ölçüm olduğunda konu başlığını ekleyip tek nokta ile döner", async () => {
      const dbRows: UserResultListRow[] = [
        {
          id: id1,
          topicId: "java-oop",
          level: 1,
          completedAt: dec1,
        },
      ];
      vi.mocked(listResultsForUser).mockResolvedValue(dbRows);

      const progress = await getMyProgress(userId);

      expect(progress).toEqual([
        {
          topicId: "java-oop",
          topicTitle: "Java Nesne Yönelimli Programlama",
          points: [{ resultId: id1, level: 1, completedAt: dec1 }],
        },
      ]);
    });

    it("konuları alfabetik sıralar, her konunun noktalarını eskiden yeniye dizer", async () => {
      // İlk ölçülen konu SQL (1 Ara) ama alfabetik olarak sonda: sort olmazsa SQL önde çıkar.
      const dbRows: UserResultListRow[] = [
        { id: id4, topicId: "java-oop", level: 3, completedAt: dec9 },
        { id: id3, topicId: "sql", level: 3, completedAt: dec8 },
        { id: id2, topicId: "java-oop", level: 2, completedAt: dec3 },
        { id: id1, topicId: "sql", level: 1, completedAt: dec1 },
      ];
      vi.mocked(listResultsForUser).mockResolvedValue(dbRows);

      const progress = await getMyProgress(userId);

      expect(progress).toEqual([
        {
          topicId: "java-oop",
          topicTitle: "Java Nesne Yönelimli Programlama",
          points: [
            { resultId: id2, level: 2, completedAt: dec3 },
            { resultId: id4, level: 3, completedAt: dec9 },
          ],
        },
        {
          topicId: "sql",
          topicTitle: "SQL ve İlişkisel Veritabanları",
          points: [
            { resultId: id1, level: 1, completedAt: dec1 },
            { resultId: id3, level: 3, completedAt: dec8 },
          ],
        },
      ]);
    });

    it("topicIndex içinde bulunmayan konu için topicTitle olarak topicId döner", async () => {
      const dbRows: UserResultListRow[] = [
        {
          id: id1,
          topicId: "silinmis-konu",
          level: 2,
          completedAt: dec1,
        },
      ];
      vi.mocked(listResultsForUser).mockResolvedValue(dbRows);

      const progress = await getMyProgress(userId);

      expect(progress).toEqual([
        {
          topicId: "silinmis-konu",
          topicTitle: "silinmis-konu",
          points: [{ resultId: id1, level: 2, completedAt: dec1 }],
        },
      ]);
    });
  });

  describe("pickTopic", () => {
    const java: TopicProgress = { topicId: "java-oop", topicTitle: "Java", points: [] };
    const sql: TopicProgress = { topicId: "sql", topicTitle: "SQL", points: [] };

    it("konu yazılmamışsa listenin ilk konusunu seçer", () => {
      expect(pickTopic([java, sql], undefined)).toBe(java);
      expect(pickTopic([sql], undefined)).toBe(sql);
    });

    it("yazılan konuyu seçer", () => {
      expect(pickTopic([java, sql], "sql")).toBe(sql);
    });

    it("listede olmayan konuda null döner", () => {
      expect(pickTopic([java, sql], "abc")).toBeNull();
    });

    it("adreste birden çok konu varsa null döner", () => {
      expect(pickTopic([java, sql], ["java-oop", "sql"])).toBeNull();
    });
  });
});
