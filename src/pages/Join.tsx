import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { supabase } from '../lib/supabase'

type Preview = { id: string; name: string; emoji: string; members: number }

export function Join() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const [preview, setPreview] = useState<Preview | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase.rpc('group_by_code', { p_code: code }).then(({ data }) => setPreview((data as Preview[])?.[0] ?? null))
  }, [code])

  async function join() {
    const { data, error } = await supabase.rpc('join_group', { p_code: code })
    if (error) return setError(error.message)
    navigate(`/g/${data}`, { replace: true })
  }

  return (
    <Layout back="/">
      {preview === undefined && <p className="text-center text-ink/50">Buscando grupo…</p>}
      {preview === null && <p className="text-center text-ink/60">Ese código no existe 😕</p>}
      {preview && (
        <div className="mt-10 rounded-3xl bg-white p-8 text-center shadow-md">
          <div className="text-6xl">{preview.emoji}</div>
          <p className="mt-4 text-ink/60">Te invitaron a</p>
          <h2 className="font-display text-3xl font-extrabold">{preview.name}</h2>
          <p className="text-sm text-ink/50">{preview.members} miembro(s)</p>
          <button onClick={join} className="mt-6 w-full rounded-xl bg-brand py-3 text-lg font-bold text-white">
            Unirme al grupo
          </button>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </div>
      )}
    </Layout>
  )
}
