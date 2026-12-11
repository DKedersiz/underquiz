import { getCurrentSession } from "@/lib/auth/current";
import { listMyResults } from "@/lib/results/service";
import { tr } from "@/messages/tr";
import Link from "next/link";
import { redirect } from "next/navigation";

export default async function ResultsPage() {
  const { user } = await getCurrentSession();

  if (!user) {
    redirect("/login/github");
  }

  const results = await listMyResults(user.id);
  const t = tr.myResults;

  return (
    <section>
      <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>

      {results.length === 0 ? (
        <p className="mt-6 text-muted">
          {t.empty}{" "}
          <Link
            href="/"
            className="font-medium text-accent underline underline-offset-2"
          >
            {t.startLink}
          </Link>
        </p>
      ) : (
        <ul className="mt-6 grid gap-3">
          {results.map((result) => (
            <li key={result.id}>
              <Link
                href={`/sonuclarim/${result.id}`}
                className="flex items-baseline justify-between gap-3 rounded-xl border border-line bg-surface p-5 transition hover:border-accent"
              >
                <span className="font-display text-lg font-semibold">
                  {result.topicTitle}
                </span>
                <span className="text-sm text-muted">
                  {tr.levelNames[result.level]} ·{" "}
                  {result.completedAt.toLocaleDateString("tr-TR", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}