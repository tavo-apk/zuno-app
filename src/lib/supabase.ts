import { createClient } from '@supabase/supabase-js'

// La URL y la anon key son públicas por diseño (la seguridad la da RLS).
// Se usan como respaldo si las variables de entorno faltan o vienen mal pegadas.
const DEFAULT_URL = 'https://wcbtdwrhfvafycvarqrg.supabase.co'
const DEFAULT_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndjYnRkd3JoZnZhZnljdmFycXJnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5NDE0ODYsImV4cCI6MjExMjUxNzQ4Nn0.P7Swp1aZFSyOwRdldzux-r-M062HrwMwfhMvbGoxK1g'

const isClean = (v: unknown): v is string => typeof v === 'string' && /^[\x21-\x7e]+$/.test(v)

const envUrl = import.meta.env.VITE_SUPABASE_URL
const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = createClient(
  isClean(envUrl) ? envUrl : DEFAULT_URL,
  isClean(envKey) && envKey.startsWith('eyJ') && envKey.length > 100 ? envKey : DEFAULT_ANON_KEY,
)
