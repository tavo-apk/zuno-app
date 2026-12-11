import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'

const steps = [
  { emoji: '👥', title: 'Arma tu grupo', text: 'Invita a tus amigos con un código o QR.' },
  { emoji: '🎯', title: 'Misión del día', text: 'La IA crea un reto a la medida del grupo: fotos o preguntas.' },
  { emoji: '🗳️', title: 'Votan entre todos', text: 'Subes tu prueba y la mayoría decide si es válida.' },
  { emoji: '🔥', title: 'Cuiden la racha', text: 'Cada día cumplido suma a la racha del grupo.' },
]

export function Welcome() {
  const { signIn } = useAuth()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await signIn(name.trim())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-10">
      <div className="text-center">
        <img src="/icon.svg" alt="" className="mx-auto h-20 w-20 drop-shadow-lg" />
        <h1 className="mt-4 font-display text-6xl font-bold text-brand leading-none">Zuno</h1>
        <p className="mt-3 text-lg text-ink/70">
          La misión diaria de tu grupo. Cúmplanla todos juntos y no rompan la racha 🔥
        </p>
      </div>

      <ol className="mt-8 grid grid-cols-2 gap-3">
        {steps.map((s) => (
          <li key={s.title} className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="text-3xl">{s.emoji}</div>
            <div className="mt-2 font-bold">{s.title}</div>
            <div className="text-sm text-ink/60">{s.text}</div>
          </li>
        ))}
      </ol>

      <form onSubmit={onSubmit} className="mt-8 rounded-3xl bg-brand p-5 text-white shadow-xl shadow-brand/30">
        <label className="text-sm font-semibold text-white/70" htmlFor="name">
          ¿Cómo te llamas?
        </label>
        <input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={30}
          placeholder="Tu nombre o apodo"
          className="mt-2 w-full rounded-xl bg-white px-4 py-3 text-ink outline-none"
        />
        <button
          disabled={busy || !name.trim()}
          className="mt-4 w-full rounded-xl bg-coral py-3 font-display text-xl font-bold disabled:opacity-50"
        >
          {busy ? 'Entrando…' : '¡Empezar!'}
        </button>
        {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      </form>
    </div>
  )
}
