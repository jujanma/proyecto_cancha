"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getMatchBundle, joinMatch, removeSignup } from "@/lib/api";
import {
  getAdminToken,
  getOrCreateParticipantToken,
  setAdminToken,
  sha256Hex,
} from "@/lib/identity";
import type { MatchBundle, SlotType } from "@/lib/types";

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function SlotSection({
  title,
  emoji,
  type,
  total,
  signups,
  myHash,
  isAdmin,
  code,
  onChanged,
  busyId,
  setBusyId,
}: {
  title: string;
  emoji: string;
  type: SlotType;
  total: number;
  signups: MatchBundle["signups"];
  myHash: string | null;
  isAdmin: boolean;
  code: string;
  onChanged: () => Promise<void>;
  busyId: string | null;
  setBusyId: (id: string | null) => void;
}) {
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taken = signups.filter((s) => s.slot_type === type);
  const free = Math.max(0, total - taken.length);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError("Escribe un nombre.");
      return;
    }
    setError(null);
    setAdding(true);
    try {
      const participantToken = getOrCreateParticipantToken();
      await joinMatch({
        code,
        slot_type: type,
        display_name: clean,
        participant_token: participantToken,
      });
      setName("");
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo anotar.");
      await onChanged();
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(signupId: string) {
    if (!confirm("¿Quitar esta inscripción?")) return;
    setError(null);
    setBusyId(signupId);
    try {
      const participantToken = getOrCreateParticipantToken();
      const adminToken = getAdminToken(code) || "";
      await removeSignup({
        signup_id: signupId,
        participant_token: participantToken,
        admin_token: adminToken,
      });
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo quitar.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="field-card rounded-2xl p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-white">
          <span className="mr-2" aria-hidden>
            {emoji}
          </span>
          {title}
        </h2>
        <span className="rounded-full bg-white/10 px-3 py-1 text-sm text-emerald-100/90">
          {taken.length} / {total}
        </span>
      </div>

      <ul className="space-y-2">
        {taken.map((s) => {
          const isMine = myHash !== null && s.participant_token_hash === myHash;
          const canRemove = isMine || isAdmin;
          return (
            <li
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 text-xs font-semibold text-emerald-200">
                  {s.display_name.trim().charAt(0).toUpperCase() || "?"}
                </span>
                <span className="truncate text-sm text-white">{s.display_name}</span>
                {isMine && (
                  <span className="shrink-0 rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-emerald-200">
                    vos
                  </span>
                )}
              </div>
              {canRemove && (
                <button
                  type="button"
                  className="btn-danger shrink-0"
                  onClick={() => handleRemove(s.id)}
                  disabled={busyId === s.id}
                  title={isAdmin && !isMine ? "Quitar (admin)" : "Quitarme"}
                >
                  {busyId === s.id ? "..." : "Quitar"}
                </button>
              )}
            </li>
          );
        })}

        {Array.from({ length: free }).map((_, i) => (
          <li
            key={`free-${i}`}
            className="flex items-center gap-3 rounded-lg border border-dashed border-white/15 px-3 py-2.5 text-sm text-emerald-100/45"
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-xs">
              {taken.length + i + 1}
            </span>
            Lugar libre
          </li>
        ))}
      </ul>

      {free > 0 ? (
        <form onSubmit={handleAdd} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            className="input flex-1"
            placeholder="Nombre"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
          />
          <button type="submit" className="btn-primary sm:w-auto" disabled={adding}>
            {adding ? "Anotando..." : "Anotarme"}
          </button>
        </form>
      ) : (
        <p className="mt-4 text-sm text-emerald-100/60">No hay más cupos.</p>
      )}

      {error && <p className="mt-3 text-sm text-red-200">{error}</p>}
    </section>
  );
}

export default function MatchView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = (searchParams.get("c") || "").trim().toLowerCase();
  const adminParam = searchParams.get("admin");

  const [bundle, setBundle] = useState<MatchBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [myHash, setMyHash] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Guardar admin token si viene en la URL y limpiar la URL.
  useEffect(() => {
    if (!code) return;
    if (adminParam) {
      setAdminToken(code, adminParam);
      setIsAdmin(true);
      // Limpiar el param admin de la URL para no compartirlo por accidente.
      router.replace(`/partido?c=${encodeURIComponent(code)}`);
    } else {
      setIsAdmin(Boolean(getAdminToken(code)));
    }
  }, [code, adminParam, router]);

  // Calcular hash local del participante (para reconocer "mis" inscripciones)
  useEffect(() => {
    const token = getOrCreateParticipantToken();
    if (!token) return;
    sha256Hex(token).then(setMyHash).catch(() => setMyHash(null));
  }, []);

  const load = useCallback(async () => {
    if (!code) {
      setLoadError("Falta el código del partido.");
      setLoading(false);
      return;
    }
    try {
      const data = await getMatchBundle(code);
      setBundle(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Error al cargar el partido.");
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    load();
  }, [load]);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined" || !code) return "";
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("c", code);
    return url.toString();
  }, [code]);

  async function copyShareLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
      prompt("Copia este link:", shareUrl);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center text-emerald-100/80">
        Cargando partido...
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-red-200">
          {loadError}
        </p>
        <Link href="/" className="btn-secondary mt-6 inline-flex">
          Volver al inicio
        </Link>
      </main>
    );
  }

  if (!bundle) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-white">Partido no encontrado</h1>
        <p className="mt-2 text-emerald-100/70">
          Revisa que el link esté completo.
        </p>
        <Link href="/" className="btn-secondary mt-6 inline-flex">
          Volver al inicio
        </Link>
      </main>
    );
  }

  const { match, signups } = bundle;
  const when = formatDate(match.match_date);

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 py-8 sm:py-12">
      <Link
        href="/"
        className="mb-6 inline-block text-sm text-emerald-200/70 hover:text-emerald-100"
      >
        ← Crear otro partido
      </Link>

      <header className="field-card mb-6 rounded-2xl p-6 sm:p-8">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300/80">
          ⚽ Partido
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          {match.title}
        </h1>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-emerald-50/80">
          {when && <span>📅 {when}</span>}
          {match.location && <span>📍 {match.location}</span>}
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button type="button" className="btn-primary" onClick={copyShareLink}>
            {copied ? "¡Link copiado!" : "Copiar link para compartir"}
          </button>
          <span className="text-xs text-emerald-100/55 break-all">
            {shareUrl}
          </span>
        </div>

        {isAdmin && (
          <p className="mt-4 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-100">
            Sos el organizador de este partido. Puedes quitar a cualquier persona.
            Guarda este link (con tu acceso de admin) para no perderlo.
          </p>
        )}
      </header>

      <div className="grid grid-cols-1 gap-5">
        <SlotSection
          title="Arqueros"
          emoji="🧤"
          type="GK"
          total={match.goalkeeper_slots}
          signups={signups}
          myHash={myHash}
          isAdmin={isAdmin}
          code={code}
          onChanged={load}
          busyId={busyId}
          setBusyId={setBusyId}
        />
        <SlotSection
          title="Jugadores"
          emoji="🏃"
          type="PLAYER"
          total={match.player_slots}
          signups={signups}
          myHash={myHash}
          isAdmin={isAdmin}
          code={code}
          onChanged={load}
          busyId={busyId}
          setBusyId={setBusyId}
        />
      </div>

      <p className="mt-8 text-center text-xs text-emerald-100/45">
        Puedes anotarte y también agregar a otras personas. Solo puedes quitar a
        quienes anotaste desde este dispositivo (el organizador puede quitar a cualquiera).
      </p>
    </main>
  );
}
