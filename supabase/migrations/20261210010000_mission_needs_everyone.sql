-- La misión del grupo se completa solo cuando TODOS los miembros tienen su prueba aprobada.
create or replace function public.evaluate_submission(p_submission uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s submissions; m missions; g groups;
  members int; others int; yes int; no int; new_status text; approved_count int; next_streak int;
begin
  select * into s from submissions where id = p_submission;
  if s is null then return; end if;
  select count(*) into members from group_members where group_id = s.group_id;
  others := greatest(members - 1, 0);
  select count(*) filter (where approve), count(*) filter (where not approve)
    into yes, no from votes where submission_id = s.id;

  -- Prueba válida si la mayoría (al menos la mitad) de los otros miembros dice que sí
  if others = 0 or yes >= ceil(others / 2.0) then new_status := 'approved';
  elsif no > others / 2.0 then new_status := 'rejected';
  else new_status := 'pending';
  end if;
  if new_status <> s.status then
    update submissions set status = new_status where id = s.id;
  end if;

  select * into m from missions where id = s.mission_id;
  if m.completed_at is not null then return; end if;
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
