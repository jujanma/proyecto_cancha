import CreateMatchForm from "@/components/CreateMatchForm";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col px-4 py-10 sm:py-16">
      <header className="mb-8 text-center">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-emerald-300/80">
          ⚽ La Cancha
        </p>
        <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
          Arma tu partido
        </h1>
        <p className="mx-auto mt-4 max-w-md text-base text-emerald-50/75">
          Crea el partido, define los cupos y comparte el link. Cada uno se anota
          solo, sin registrarse.
        </p>
      </header>

      <section className="field-card rounded-2xl p-6 shadow-2xl sm:p-8">
        <CreateMatchForm />
      </section>

      <footer className="mt-8 text-center text-xs text-emerald-100/45">
        Hecho para el grupo. Gratis y sin cuentas.
      </footer>
    </main>
  );
}
