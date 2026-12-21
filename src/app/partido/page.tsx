import { Suspense } from "react";
import MatchView from "@/components/MatchView";

export default function PartidoPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-3xl px-4 py-16 text-center text-emerald-100/80">
          Cargando partido...
        </main>
      }
    >
      <MatchView />
    </Suspense>
  );
}
