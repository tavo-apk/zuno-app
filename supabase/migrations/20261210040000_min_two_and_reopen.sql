-- 1) Una misión necesita al menos 2 integrantes: nadie se aprueba solo.
-- 2) Si alguien se une después de cumplir la misión de hoy, la misión se reabre
--    (deben cumplir TODOS) y la racha de hoy se descuenta hasta que se vuelva a cumplir.

create or replace function public.evaluate_submission(p_submission uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s submissions; m missions; g groups;
  members int; others int; yes int; no int; new_status text; approved_count int; next_streak int;
begin
  select * into s from submissions where id = p_submission;
  if s is null then return; end if;
  select count(*) into members from group_members where group_id = s.group_id;
  others := members - 1;
  select count(*) filter (where approve), count(*) filter (where not approve)
    into yes, no from votes where submission_id = s.id;

  if others < 1 then new_status := 'pending';               -- solo: espera a que alguien se una
  elsif yes >= ceil(others / 2.0) then new_status := 'approved';
  elsif no > others / 2.0 then new_status := 'rejected';
  else new_status := 'pending';
  end if;
  if new_status <> s.status then
    update submissions set status = new_status where id = s.id;
  end if;

  select * into m from missions where id = s.mission_id;
  if m.completed_at is not null or members < 2 then return; end if;
  select count(*) into approved_count from submissions where mission_id = m.id and status = 'approved';
  if approved_count >= members then
    update missions set completed_at = now() where id = m.id;
    select * into g from groups where id = m.group_id for update;
    if g.last_completed_date is distinct from m.mission_date then
      next_streak := case when g.last_completed_date = m.mission_date - 1 then g.streak + 1 else 1 end;
      update groups set streak = next_streak, best_streak = greatest(g.best_streak, next_streak),
        last_completed_date = m.mission_date where id = g.id;
    end if;
  end if;
end $$;
revoke execute on function public.evaluate_submission(uuid) from public, anon, authenticated;

create or replace function public.on_member_join() returns trigger
language plpgsql security definer set search_path = public as $$
declare g groups; reopened int; s record;
begin
  -- Reabrir la misión de hoy si ya estaba cumplida
  update missions set completed_at = null
   where group_id = new.group_id and mission_date = today_sv() and completed_at is not null;
  get diagnostics reopened = row_count;
  if reopened > 0 then
    select * into g from groups where id = new.group_id for update;
    if g.last_completed_date = today_sv() then
      update groups set
        streak = greatest(g.streak - 1, 0),
        last_completed_date = case when g.streak - 1 > 0 then today_sv() - 1 else null end
      where id = g.id;
    end if;
  end if;
  -- Re-evaluar solo las pruebas pendientes de hoy (no se le quita la aprobación a nadie)
  for s in select sub.id from submissions sub join missions mi on mi.id = sub.mission_id
           where sub.group_id = new.group_id and sub.status = 'pending' and mi.mission_date = today_sv() loop
    perform evaluate_submission(s.id);
  end loop;
  return null;
end $$;

drop trigger if exists members_join on public.group_members;
create trigger members_join after insert on public.group_members
  for each row execute function public.on_member_join();
