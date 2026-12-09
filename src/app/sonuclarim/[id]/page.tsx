import { getCurrentSession } from "@/lib/auth/current";
import { getMyResult } from "@/lib/results/service";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Bar, Card } from "@/components/quiz/ui";
import { formatScore } from "@/lib/format";
import { tr } from "@/messages/tr";

export default async function ResultDetailPage({params,}: PageProps<"/sonuclarim/[id]">) {
    const { id } = await params;
    const { user } = await getCurrentSession();

    if (!user) {
        redirect("/login/github");
    }

    const result = await getMyResult(id, user.id);

    if (!result) {
        notFound();
    }

    const t = tr.results;

    return (
        <div className="space-y-10">
            <section>
                <Link href="/sonuclarim" className="text-sm text-muted underline underline-offset-2 hover:text-accent">
                    {tr.myResults.backToList}
                </Link>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight">{result.topicTitle}</h1>
                <p className="mt-1 text-sm text-muted">
                    {result.completedAt.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })}
                </p>
                <Card className="mt-6">
                    <p className="font-sans text-sm font-medium text-muted">{t.yourLevel}</p>
                    <p className="mt-1 font-display text-4xl font-semibold tracking-tight">
                        {result.level > 0 && <span className="text-accent">{result.level} · </span>}
                        {tr.levelNames[result.level]}
                    </p>
                    {result.level === 0 && <p className="mt-3 max-w-xl leading-relaxed text-muted">{t.belowOne}</p>}
                </Card>
            </section>

            <section>
                <h2 className="text-lg font-semibold">{t.ladderTitle}</h2>
                <div className="mt-4 space-y-2">
                    {result.levels
                        .filter((l) => l.max > 0)
                        .map((l) => (
                            <div key={l.level} className="flex items-center gap-4">
                                <span className="w-36 shrink-0 text-sm">
                                    <span className="text-muted">{l.level} · </span>
                                    {tr.levelNames[l.level]}
                                </span>
                                <Bar value={l.earned} max={l.max} tone={l.passed ? "good" : "warn"} />
                                <span className="w-24 shrink-0 text-right text-sm text-muted">
                                    {formatScore(l.earned)}/{l.max} · {l.passed ? t.passedLevel : t.failedLevel}
                                </span>
                            </div>
                        ))}
                </div>
            </section>

            <section>
                <h2 className="text-lg font-semibold">{t.subtopicsTitle}</h2>
                <div className="mt-4 divide-y divide-line border-y border-line">
                    {result.subtopics.map((s) => (
                        <div key={s.id} className="flex items-center gap-4 py-3">
                            <span className="w-36 shrink-0 text-sm sm:w-56">{s.title}</span>
                            <Bar value={s.earned} max={s.max} tone="accent" />
                            <span className="w-24 shrink-0 text-right text-sm text-muted">
                                {formatScore(s.earned)}/{s.max}
                            </span>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );

}