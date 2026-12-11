import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-24">
      <p className="text-base font-semibold tracking-[0.14em] text-gold uppercase">Lattix</p>
      <h1 className="font-display mt-3 text-4xl">That page is not in the journal.</h1>
      <Link href="/" className="btn btn-primary mt-6">
        Back home
      </Link>
    </main>
  );
}
