-- Esquema para "Proyecto Cancha" (Supabase / Postgres)
-- Ejecutar en el SQL Editor de Supabase (plan gratuito).
-- Seguro para uso interno: las mutaciones se hacen via RPCs con reglas.

create extension if not exists pgcrypto;

-- =========================
-- Tablas
-- =========================
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  match_date timestamptz,
  location text,
  goalkeeper_slots int not null check (goalkeeper_slots >= 0),
  player_slots int not null check (player_slots >= 0),
  bench_enabled boolean not null default false,
  admin_token_hash text not null,
  created_at timestamptz not null default now(),
  constraint matches_has_slots check (goalkeeper_slots + player_slots > 0)
);

create table if not exists public.signups (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  slot_type text not null check (slot_type in ('GK', 'PLAYER')),
  display_name text not null check (char_length(trim(display_name)) > 0),
  participant_token_hash text not null,
  is_bench boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists signups_match_id_idx on public.signups(match_id);
create index if not exists signups_match_slot_idx on public.signups(match_id, slot_type);

-- =========================
-- RLS: bloquear acceso directo; solo via RPC (SECURITY DEFINER)
-- =========================
alter table public.matches enable row level security;
alter table public.signups enable row level security;

-- Sin policies = sin acceso directo para anon/authenticated.
-- (Los RPCs abajo son SECURITY DEFINER y se ejecutan como owner.)

-- =========================
-- RPC: crear partido
-- =========================
create or replace function public.create_match(
  p_title text,
  p_match_date timestamptz,
  p_location text,
  p_goalkeeper_slots int,
  p_player_slots int,
  p_bench_enabled boolean,
  p_admin_token text
)
returns table(code text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
  v_title text;
  v_admin_hash text;
begin
  v_title := trim(coalesce(p_title, ''));
  if v_title = '' then
    raise exception 'El nombre del partido es obligatorio.';
  end if;
  if p_goalkeeper_slots < 0 or p_player_slots < 0 then
    raise exception 'Los cupos no pueden ser negativos.';
  end if;
  if coalesce(p_goalkeeper_slots, 0) + coalesce(p_player_slots, 0) <= 0 then
    raise exception 'Debe haber al menos un cupo.';
  end if;
  if coalesce(trim(p_admin_token), '') = '' then
    raise exception 'Falta el token de administrador.';
  end if;

  v_admin_hash := encode(digest(p_admin_token, 'sha256'), 'hex');

  -- Generar código corto único (8 chars)
  loop
    v_code := lower(substr(encode(gen_random_bytes(6), 'hex'), 1, 8));
    exit when not exists (select 1 from public.matches m where m.code = v_code);
  end loop;

  insert into public.matches (code, title, match_date, location, goalkeeper_slots, player_slots, bench_enabled, admin_token_hash)
  values (v_code, v_title, p_match_date, nullif(trim(p_location), ''), p_goalkeeper_slots, p_player_slots, coalesce(p_bench_enabled, false), v_admin_hash);

  return query select v_code;
end;
$$;

-- =========================
-- RPC: obtener partido + inscripciones (sin exponer hash admin)
-- =========================
create or replace function public.get_match_bundle(p_code text)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_match record;
  v_signups json;
begin
  select m.id, m.code, m.title, m.match_date, m.location, m.goalkeeper_slots, m.player_slots, m.bench_enabled, m.created_at
  into v_match
  from public.matches m
  where m.code = lower(trim(p_code));

  if not found then
    return json_build_object('match', null, 'signups', '[]'::json);
  end if;

  select coalesce(json_agg(row_to_json(s) order by s.created_at asc), '[]'::json)
  into v_signups
  from (
    select id, match_id, slot_type, display_name, participant_token_hash, is_bench, created_at
    from public.signups
    where match_id = v_match.id
  ) s;

  return json_build_object(
    'match', row_to_json(v_match),
    'signups', v_signups
  );
end;
$$;

-- =========================
-- RPC: anotarse (atómico; evita sobrecupo)
-- =========================
create or replace function public.join_match(
  p_code text,
  p_slot_type text,
  p_display_name text,
  p_participant_token text
)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_match public.matches%rowtype;
  v_count int;
  v_limit int;
  v_name text;
  v_signup public.signups%rowtype;
  v_participant_hash text;
begin
  v_name := trim(coalesce(p_display_name, ''));
  if v_name = '' then
    raise exception 'El nombre es obligatorio.';
  end if;
  if char_length(v_name) > 40 then
    raise exception 'El nombre es demasiado largo (máx. 40).';
  end if;
  if p_slot_type not in ('GK', 'PLAYER') then
    raise exception 'Tipo de cupo inválido.';
  end if;
  if coalesce(trim(p_participant_token), '') = '' then
    raise exception 'Falta la identidad del participante.';
  end if;

  v_participant_hash := encode(digest(p_participant_token, 'sha256'), 'hex');

  -- Bloquea la fila del partido para serializar inscripciones y evitar race condition.
  select * into v_match
  from public.matches
  where code = lower(trim(p_code))
  for update;

  if not found then
    raise exception 'El partido no existe.';
  end if;

  if p_slot_type = 'GK' then
    v_limit := v_match.goalkeeper_slots;
  else
    v_limit := v_match.player_slots;
  end if;

  select count(*) into v_count
  from public.signups
  where match_id = v_match.id and slot_type = p_slot_type and is_bench = false;

  if v_count >= v_limit then
    if not v_match.bench_enabled then
      raise exception 'No quedan cupos disponibles en esta posición.';
    end if;
    -- Cupo principal lleno pero banca habilitada: entra a la banca.
    insert into public.signups (match_id, slot_type, display_name, participant_token_hash, is_bench)
    values (v_match.id, p_slot_type, v_name, v_participant_hash, true)
    returning * into v_signup;
  else
    insert into public.signups (match_id, slot_type, display_name, participant_token_hash, is_bench)
    values (v_match.id, p_slot_type, v_name, v_participant_hash, false)
    returning * into v_signup;
  end if;

  return row_to_json(v_signup);
end;
$$;

-- =========================
-- RPC: eliminar inscripción (solo admin o el propio participante)
-- =========================
create or replace function public.remove_signup(
  p_signup_id uuid,
  p_participant_token text,
  p_admin_token text
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_signup record;
  v_is_admin boolean;
  v_is_owner boolean;
  v_admin_hash text;
  v_participant_hash text;
  v_promote_id uuid;
begin
  select s.id, s.match_id, s.slot_type, s.is_bench, s.participant_token_hash, m.admin_token_hash
  into v_signup
  from public.signups s
  join public.matches m on m.id = s.match_id
  where s.id = p_signup_id;

  if not found then
    -- Idempotente: si ya no existe, lo tratamos como "ok"
    return true;
  end if;

  v_admin_hash := case when coalesce(trim(p_admin_token), '') = '' then '' else encode(digest(p_admin_token, 'sha256'), 'hex') end;
  v_participant_hash := case when coalesce(trim(p_participant_token), '') = '' then '' else encode(digest(p_participant_token, 'sha256'), 'hex') end;

  v_is_admin := v_admin_hash <> '' and v_signup.admin_token_hash = v_admin_hash;
  v_is_owner := v_participant_hash <> '' and v_signup.participant_token_hash = v_participant_hash;

  if not (v_is_admin or v_is_owner) then
    return false;
  end if;

  delete from public.signups where id = p_signup_id;

  -- Si se liberó un cupo principal, promover al primero de la banca (FIFO).
  if not v_signup.is_bench then
    select id into v_promote_id
    from public.signups
    where match_id = v_signup.match_id
      and slot_type = v_signup.slot_type
      and is_bench = true
    order by created_at asc
    limit 1;

    if v_promote_id is not null then
      update public.signups set is_bench = false where id = v_promote_id;
    end if;
  end if;

  return true;
end;
$$;

-- =========================
-- Permisos de ejecución para el rol anon (cliente web)
-- =========================
grant usage on schema public to anon;
grant execute on function public.create_match(text, timestamptz, text, int, int, boolean, text) to anon;
grant execute on function public.get_match_bundle(text) to anon;
grant execute on function public.join_match(text, text, text, text) to anon;
grant execute on function public.remove_signup(uuid, text, text) to anon;
