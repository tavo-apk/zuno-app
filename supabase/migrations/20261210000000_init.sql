-- Misión Diaria: esquema base
-- Grupos, miembros, misiones diarias, envíos (fotos/respuestas), votos y rachas.

create extension if not exists pgcrypto;

-- Fecha "de hoy" en El Salvador (las misiones son diarias por grupo)
create or replace function public.today_sv() returns date
language sql stable as $$ select (now() at time zone 'America/El_Salvador')::date $$;

-- ───────────── Tablas ─────────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  emoji text not null default '🔥',
  vibe text not null default '' check (char_length(vibe) <= 200),
  invite_code text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 6)),
  streak int not null default 0,
  best_streak int not null default 0,
  last_completed_date date,
  created_by uuid not null references auth.users on delete cascade default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on public.group_members (user_id);

create table public.missions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  mission_date date not null default public.today_sv(),
  title text not null,
  description text not null,
  kind text not null check (kind in ('photo', 'question')),
  emoji text not null default '🎯',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (group_id, mission_date)
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions on delete cascade,
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  photo_path text,
  answer_text text check (char_length(answer_text) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  unique (mission_id, user_id),
  check (photo_path is not null or answer_text is not null)
);
create index on public.submissions (group_id);

create table public.votes (
  submission_id uuid not null references public.submissions on delete cascade,
  voter_id uuid not null references auth.users on delete cascade default auth.uid(),
  group_id uuid not null references public.groups on delete cascade,
  approve boolean not null,
  created_at timestamptz not null default now(),
  primary key (submission_id, voter_id)
);

-- ───────────── Helpers ─────────────
create or replace function public.is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = auth.uid())
$$;

-- Crear grupo (el creador entra como miembro)
create or replace function public.create_group(p_name text, p_emoji text default '🔥', p_vibe text default '')
returns public.groups
language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  insert into groups (name, emoji, vibe, created_by)
  values (trim(p_name), coalesce(nullif(p_emoji, ''), '🔥'), coalesce(p_vibe, ''), auth.uid())
  returning * into g;
  insert into group_members (group_id, user_id) values (g.id, auth.uid());
  return g;
end $$;

-- Unirse con código de invitación
create or replace function public.join_group(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select id into gid from groups where invite_code = upper(trim(p_code));
  if gid is null then raise exception 'Código inválido'; end if;
  insert into group_members (group_id, user_id) values (gid, auth.uid()) on conflict do nothing;
  return gid;
end $$;

-- Vista previa del grupo antes de unirse (nombre/emoji por código)
create or replace function public.group_by_code(p_code text)
returns table (id uuid, name text, emoji text, members bigint)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.emoji, (select count(*) from group_members m where m.group_id = g.id)
  from groups g where g.invite_code = upper(trim(p_code))
$$;

-- ───────────── Lógica de votos y rachas ─────────────
-- Una prueba se aprueba si al menos la mitad de los OTROS miembros vota que sí.
-- Se rechaza si más de la mitad vota que no.
-- La misión del grupo se cumple cuando la mayoría de miembros tiene su prueba aprobada.
create or replace function public.evaluate_submission(p_submission uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s submissions;
  m missions;
  members int;
  others int;
  yes int;
  no int;
  new_status text;
  approved_count int;
  g groups;
begin
  select * into s from submissions where id = p_submission;
  if s is null then return; end if;
  select count(*) into members from group_members where group_id = s.group_id;
  others := greatest(members - 1, 0);
  select count(*) filter (where approve), count(*) filter (where not approve)
    into yes, no from votes where submission_id = s.id;

  if others = 0 or yes >= ceil(others / 2.0) then new_status := 'approved';
  elsif no > others / 2.0 then new_status := 'rejected';
  else new_status := 'pending';
  end if;

  if new_status <> s.status then
    update submissions set status = new_status where id = s.id;
  end if;

  -- ¿Se cumplió la misión del grupo?
  select * into m from missions where id = s.mission_id;
  if m.completed_at is not null then return; end if;
  select count(*) into approved_count from submissions where mission_id = m.id and status = 'approved';
  if approved_count >= ceil(members / 2.0) and approved_count > 0 then
    update missions set completed_at = now() where id = m.id;
    select * into g from groups where id = m.group_id for update;
    if g.last_completed_date is distinct from m.mission_date then
      update groups set
        streak = case when g.last_completed_date = m.mission_date - 1 then g.streak + 1 else 1 end,
        best_streak = greatest(g.best_streak, case when g.last_completed_date = m.mission_date - 1 then g.streak + 1 else 1 end),
        last_completed_date = m.mission_date
      where id = g.id;
    end if;
  end if;
end $$;

create or replace function public.on_vote_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform evaluate_submission(coalesce(new.submission_id, old.submission_id));
  return null;
end $$;
create trigger votes_evaluate after insert or update or delete on public.votes
  for each row execute function public.on_vote_change();

create or replace function public.on_submission_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform evaluate_submission(new.id);
  return null;
end $$;
create trigger submissions_evaluate after insert on public.submissions
  for each row execute function public.on_submission_insert();

-- ───────────── RLS ─────────────
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.missions enable row level security;
alter table public.submissions enable row level security;
alter table public.votes enable row level security;

create policy "perfiles visibles" on public.profiles for select to authenticated using (true);
create policy "crear mi perfil" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "editar mi perfil" on public.profiles for update to authenticated using (id = auth.uid());

create policy "ver mis grupos" on public.groups for select to authenticated using (public.is_member(id));

create policy "ver miembros" on public.group_members for select to authenticated using (public.is_member(group_id));
create policy "salir del grupo" on public.group_members for delete to authenticated using (user_id = auth.uid());

create policy "ver misiones" on public.missions for select to authenticated using (public.is_member(group_id));

create policy "ver envíos" on public.submissions for select to authenticated using (public.is_member(group_id));
create policy "enviar prueba" on public.submissions for insert to authenticated with check (
  user_id = auth.uid()
  and public.is_member(group_id)
  and exists (select 1 from missions m where m.id = mission_id and m.group_id = submissions.group_id
              and m.mission_date = public.today_sv())
);
create policy "borrar mi envío" on public.submissions for delete to authenticated using (user_id = auth.uid() and status <> 'approved');

create policy "ver votos" on public.votes for select to authenticated using (public.is_member(group_id));
create policy "votar" on public.votes for insert to authenticated with check (
  voter_id = auth.uid()
  and public.is_member(group_id)
  and exists (select 1 from submissions s where s.id = submission_id and s.group_id = votes.group_id and s.user_id <> auth.uid())
);
create policy "cambiar mi voto" on public.votes for update to authenticated using (voter_id = auth.uid()) with check (voter_id = auth.uid());

grant execute on function public.create_group(text, text, text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.group_by_code(text) to authenticated;
revoke execute on function public.evaluate_submission(uuid) from public, anon, authenticated;

-- ───────────── Storage: fotos de misiones ─────────────
insert into storage.buckets (id, name, public) values ('mission-photos', 'mission-photos', true)
on conflict (id) do nothing;

create policy "subir foto a mi grupo" on storage.objects for insert to authenticated with check (
  bucket_id = 'mission-photos' and public.is_member(((storage.foldername(name))[1])::uuid)
);

-- ───────────── Realtime ─────────────
alter publication supabase_realtime add table public.submissions, public.votes, public.missions, public.groups, public.group_members;
