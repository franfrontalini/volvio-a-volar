-- Tabla de tiempos de "Volvió a volar". Pegalo en Supabase > SQL Editor y ejecutalo.

create table if not exists public.times (
  id          bigint generated always as identity primary key,
  name        text        not null check (char_length(name) between 2 and 16
                                          and name !~ '[<>"''`\\{}\[\]]'),
  car         text        not null check (car in ('a4', 'pava', 'alfajor')),
  time_ms     integer     not null check (time_ms between 25000 and 600000),
  score       integer     not null default 0 check (score between -5000 and 5000),
  created_at  timestamptz not null default now()
);

-- Si ya habías creado la tabla con la versión anterior (sin puntos):
alter table public.times add column if not exists score integer not null default 0
  check (score between -5000 and 5000);

create index if not exists times_time_ms_idx on public.times (time_ms asc);

-- RLS: el público (anon) solo puede INSERTAR y LEER. Nada de UPDATE ni DELETE.
alter table public.times enable row level security;

drop policy if exists "times_select_anon" on public.times;
create policy "times_select_anon" on public.times
  for select to anon, authenticated using (true);

drop policy if exists "times_insert_anon" on public.times;
create policy "times_insert_anon" on public.times
  for insert to anon, authenticated with check (true);  -- los CHECK de la tabla validan los datos

revoke update, delete, truncate on public.times from anon, authenticated;
grant select, insert on public.times to anon, authenticated;

-- (Opcional) Freno anti-spam simple: máximo 30 envíos por minuto en total.
create or replace function public.times_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.times where created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate limit';
  end if;
  return new;
end $$;

drop trigger if exists times_rate_limit on public.times;
create trigger times_rate_limit before insert on public.times
  for each row execute function public.times_rate_limit();
