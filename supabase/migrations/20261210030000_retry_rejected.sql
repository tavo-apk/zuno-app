-- Cada quien puede borrar su propia foto (para reintentar una prueba rechazada).
create policy "borrar mi foto" on storage.objects for delete to authenticated using (
  bucket_id = 'mission-photos' and owner_id = auth.uid()::text
);
