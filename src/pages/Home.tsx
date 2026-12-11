import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { useAuth } from '../lib/auth'
import { liveStreak } from '../lib/streak'
import { supabase } from '../lib/supabase'
import type { Group } from '../lib/types'

const EMOJIS = ['🔥', '🌮', '⚽', '🎮', '📚', '☕', '🌋', '🎸', '🐶', '🌴']

export function Home() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [groups, setGroups] = useState<Group[] | null>(null)
  const [mode, setMode] = useState<'none' | 'create' | 'join'>('none')
  const [name, setName] = useState('')
  const [vibe, setVibe] = useState('')
  const [emoji, setEmoji] = useState('🔥')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase
      .from('groups')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data }) => setGroups(data ?? []))
  }, [])

  async function create(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { data, error } = await supabase.rpc('create_group', { p_name: name, p_emoji: emoji, p_vibe: vibe })
    setBusy(false)
    if (error) return setError(error.message)
    navigate(`/g/${(data as Group).id}`)
  }

  async function join(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { data, error } = await supabase.rpc('join_group', { p_code: code })
    setBusy(false)
    if (error) return setError(error.message)
    navigate(`/g/${data}`)
  }

  return (
    <Layout>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-ink/60">Hola,</p>
          <h2 className="font-display text-3xl font-extrabold leading-none">{profile?.display_name ?? '👋'}</h2>
        </div>
        <button onClick={signOut} className="text-sm text-ink/50 underline">
          Salir
        </button>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <button
          onClick={() => setMode(mode === 'create' ? 'none' : 'create')}
          className="rounded-2xl bg-brand p-4 text-left font-bold text-white shadow-md"
        >
          <div className="text-2xl">＋</div>Crear grupo
        </button>
        <button
          onClick={() => setMode(mode === 'join' ? 'none' : 'join')}
          className="rounded-2xl bg-ink p-4 text-left font-bold text-white shadow-md"
        >
          <div className="text-2xl">🔑</div>Unirme con código
        </button>
      </div>

      {mode === 'create' && (
        <form onSubmit={create} className="mt-4 space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            required
            placeholder="Nombre del grupo"
            className="w-full rounded-xl border border-ink/10 px-4 py-3"
          />
          <textarea
            value={vibe}
            onChange={(e) => setVibe(e.target.value)}
            maxLength={200}
            rows={2}
            placeholder="¿Quiénes son y qué les gusta? (la IA usa esto para crear sus misiones)"
            className="w-full rounded-xl border border-ink/10 px-4 py-3 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            {EMOJIS.map((e) => (
              <button
                type="button"
                key={e}
                onClick={() => setEmoji(e)}
                className={`h-10 w-10 rounded-xl text-xl ${emoji === e ? 'bg-sun ring-2 ring-ink' : 'bg-ink/5'}`}
              >
                {e}
              </button>
            ))}
          </div>
          <button disabled={busy} className="w-full rounded-xl bg-brand py-3 font-bold text-white disabled:opacity-50">
            {busy ? 'Creando…' : 'Crear grupo'}
          </button>
        </form>
      )}

      {mode === 'join' && (
        <form onSubmit={join} className="mt-4 flex gap-2 rounded-2xl bg-white p-4 shadow-sm">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={6}
            required
            placeholder="CÓDIGO"
            className="w-full rounded-xl border border-ink/10 px-4 py-3 text-center font-mono text-xl tracking-[0.3em]"
          />
          <button disabled={busy} className="rounded-xl bg-ink px-5 font-bold text-white disabled:opacity-50">
            Entrar
          </button>
        </form>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

      <h3 className="mt-8 font-display text-xl font-extrabold">Mis grupos</h3>
      {groups === null && <p className="text-ink/50">Cargando…</p>}
      {groups?.length === 0 && (
        <p className="mt-2 rounded-2xl border-2 border-dashed border-ink/15 p-6 text-center text-ink/50">
          Aún no tienes grupos. Crea uno o únete con un código.
        </p>
      )}
      <ul className="mt-3 space-y-3">
        {groups?.map((g) => {
          const s = liveStreak(g)
          return (
            <li key={g.id}>
              <Link to={`/g/${g.id}`} className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm">
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-sun/40 text-2xl">{g.emoji}</span>
                <span className="flex-1 font-bold">{g.name}</span>
                <span className={`rounded-full px-3 py-1 text-sm font-bold ${s ? 'bg-brand text-white' : 'bg-ink/5 text-ink/40'}`}>
                  🔥 {s}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Layout>
  )
}
