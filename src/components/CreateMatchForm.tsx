"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createMatch } from "@/lib/api";
import { getOrCreateParticipantToken, setAdminToken } from "@/lib/identity";

function randomToken(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID() + "-" + crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export default function CreateMatchForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [location, setLocation] = useState("");
  const [gkSlots, setGkSlots] = useState(2);
  const [playerSlots, setPlayerSlots] = useState(10);
  const [benchEnabled, setBenchEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Ponle un nombre al partido.");
      return;
    }
    if (gkSlots < 0 || playerSlots < 0) {
      setError("Los cupos no pueden ser negativos.");
      return;
    }
    if (gkSlots + playerSlots <= 0) {
      setError("Debe haber al menos un cupo.");
      return;
    }

    // Asegura que exista identidad local (no es requerido para crear, pero es útil)
    getOrCreateParticipantToken();

    const adminToken = randomToken();
    let matchDate: string | null = null;
    if (date) {
      // Combina fecha y hora (hora opcional) como ISO local -> UTC
      const local = new Date(`${date}T${time || "00:00"}:00`);
      if (!Number.isNaN(local.getTime())) matchDate = local.toISOString();
    }

    setLoading(true);
    try {
      const { code } = await createMatch({
        title: cleanTitle,
        match_date: matchDate,
        location: location.trim() || null,
        goalkeeper_slots: gkSlots,
        player_slots: playerSlots,
        bench_enabled: benchEnabled,
        admin_token: adminToken,
      });
      setAdminToken(code, adminToken);
      // Redirige con el token en la URL para que quede guardado también si abre ese link.
      const params = new URLSearchParams({ c: code, admin: adminToken });
      router.push(`/partido?${params.toString()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al crear el partido.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <label className="label" htmlFor="title">
          Nombre del partido *
        </label>
        <input
          id="title"
          className="input"
          placeholder="Ej: Fútbol del jueves"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="date">
            Fecha (opcional)
          </label>
          <input
            id="date"
            type="date"
            className="input"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="time">
            Hora (opcional)
          </label>
          <input
            id="time"
            type="time"
            className="input"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="location">
          Lugar (opcional)
        </label>
        <input
          id="location"
          className="input"
          placeholder="Ej: Cancha del barrio"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          maxLength={120}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="gk">
            Cupos de arqueros
          </label>
          <input
            id="gk"
            type="number"
            min={0}
            max={20}
            className="input"
            value={gkSlots}
            onChange={(e) => setGkSlots(Number(e.target.value))}
          />
        </div>
        <div>
          <label className="label" htmlFor="players">
            Cupos de jugadores
          </label>
          <input
            id="players"
            type="number"
            min={0}
            max={60}
            className="input"
            value={playerSlots}
            onChange={(e) => setPlayerSlots(Number(e.target.value))}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-white/5 px-4 py-3">
        <div>
          <p className="text-sm font-medium text-white">Habilitar banca (suplentes)</p>
          <p className="text-xs text-emerald-100/60">
            Si se llenan los cupos, se abre una banca. Cuando alguien se baja, entra el siguiente de la banca.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={benchEnabled}
          onClick={() => setBenchEnabled((v) => !v)}
          className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition ${
            benchEnabled ? "bg-emerald-400" : "bg-white/20"
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white transition ${
              benchEnabled ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      <button type="submit" className="btn-primary w-full" disabled={loading}>
        {loading ? "Creando..." : "Crear partido"}
      </button>

      <p className="text-center text-xs text-emerald-100/60">
        No hace falta registrarse. Se genera un link para compartir.
      </p>
    </form>
  );
}
