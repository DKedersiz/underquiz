"use client";
export default function ErrorPage({ retry }: { retry: () => void }) {

  return (
    <div className="py-16 text-center">
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Şu an yükleyemedik</h1>
      <p className="mt-3 text-muted">Biraz sonra tekrar dene.</p>
      <button
        onClick={retry} className="mt-8 inline-block rounded-lg bg-ink px-4 py-2 font-sans text-sm font-medium text-bg transition hover:opacity-90"
      >
        Tekrar Dene
      </button>
    </div>
  );
}
