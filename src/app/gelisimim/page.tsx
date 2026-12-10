import { getCurrentSession } from "@/lib/auth/current";
import { getMyProgress, pickTopic, getMyMisconceptions } from "@/lib/results/service";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { tr } from "@/messages/tr";
import { LevelChart } from "@/components/LevelChart";
import { Html } from "@/components/Html";

export default async function ProgressPage ({searchParams}: PageProps<"/gelisimim">) {
    const { konu } = await searchParams;
    const { user } = await getCurrentSession();

    if (!user) {
        redirect("/login/github");
    }

    const progress = await getMyProgress(user.id);

    if (progress.length === 0) {
        return (
            <section>
                <h1 className="text-3xl font-semibold tracking-tight">{tr.myProgress.title}</h1>
                <p className="mt-6 text-muted">
                    {tr.myResults.empty}{" "}
                    <Link href="/" className="font-medium text-accent underline underline-offset-2">
                        {tr.myResults.startLink}
                    </Link>
                </p>
            </section>
        );
    }

    const topic = pickTopic(progress, konu);

    if (!topic) {
        notFound();
    }

    const last = topic.points[topic.points.length - 1];
    const misconceptions = await getMyMisconceptions(user.id, topic);

    return (
        <section>
            <h1 className="text-3xl font-semibold tracking-tight">{tr.myProgress.title}</h1>
            <nav className="mt-6 flex flex-wrap gap-2">
                {progress.map((t) => (
                    <Link
                        key={t.topicId}
                        href={`/gelisimim?konu=${t.topicId}`}
                        className="rounded-full border border-line px-4 py-1.5 text-sm transition hover:border-accent"
                    >
                        {t.topicTitle}
                    </Link>
                ))}
            </nav>
            <h2 className="mt-8 text-lg font-semibold">{topic.topicTitle}</h2>
            <p className="mt-1 text-muted">
                En son sonucun:{" "}
                <span className="font-medium text-accent">
                    Seviye {last.level} · {tr.levelNames[last.level]}
                </span>{" "}
                ({last.completedAt.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })})
            </p>
            {topic.points.length === 1 ? (
                <p className="mt-6 text-muted">Bir ölçüm daha yaparsan değişimi burada görürsün.</p>
            ) : (
                <LevelChart title={topic.topicTitle} points={topic.points} />
            )}

            {misconceptions.length > 0 && (
                <>
                    <h2 className="mt-10 text-lg font-semibold">{tr.myProgress.misconceptionsTitle}</h2>
                    <p className="mt-1 text-sm text-muted">{tr.myProgress.misconceptionsNote}</p>
                    <ul className="mt-4 grid gap-3">
                        {misconceptions.map((m) => (
                            <li key={m.questionId} className="flex items-start justify-between gap-4 rounded-xl border border-line bg-surface p-5">
                                <Html html={m.html} inline />
                                <span className="shrink-0 text-sm text-muted">{tr.myProgress.times(m.count)}</span>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </section>
    );
}
