-- El creador del grupo puede eliminarlo (miembros, misiones, pruebas y votos se borran en cascada).
create policy "creador borra el grupo" on public.groups for delete to authenticated
  using (created_by = auth.uid());

-- El creador también puede borrar las fotos del grupo en Storage.
create policy "creador borra fotos del grupo" on storage.objects for delete to authenticated using (
  bucket_id = 'mission-photos'
  and exists (select 1 from public.groups g
              where g.id::text = (storage.foldername(name))[1] and g.created_by = auth.uid())
);
