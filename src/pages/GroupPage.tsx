import { QRCodeSVG } from 'qrcode.react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { useAuth } from '../lib/auth'
import { liveStreak, todaySV } from '../lib/streak'
import { supabase } from '../lib/supabase'
import type { Group, Mission, Profile, Submission, Vote } from '../lib/types'

const photoUrl = (path: string) => supabase.storage.from('mission-photos').getPublicUrl(path).data.publicUrl

export function GroupPage() {
  const { id = '' } = useParams()
  const { session } = useAuth()
  const me = session!.user.id
  const [group, setGroup] = useState<Group | null>(null)
  const [members, setMembers] = useState<Profile[]>([])
  const [mission, setMission] = useState<Mission | null>(null)
  const [missionError, setMissionError] = useState<string | null>(null)
  const [subs, setSubs] = useState<Submission[]>([])
  const [votes, setVotes] = useState<Vote[]>([])
  const [showInvite, setShowInvite] = useState(false)

  const load = useCallback(async () => {
    const [{ data: g }, { data: mem }, { data: m }] = await Promise.all([
      supabase.from('groups').select('*').eq('id', id).single(),
      supabase.from('group_members').select('user_id').eq('group_id', id),
      supabase.from('missions').select('*').eq('group_id', id).eq('mission_date', todaySV()).maybeSingle(),
    ])
    setGroup(g)
    const ids = (mem ?? []).map((x) => x.user_id)
    if (ids.length) {
      const { data: profs } = await supabase.from('profiles').select('id, display_name').in('id', ids)
      setMembers(profs ?? [])
    }
    setMission(m)
    if (m) {
      const { data: s } = await supabase.from('submissions').select('*').eq('mission_id', m.id).order('created_at')
      setSubs(s ?? [])
      const { data: v } = await supabase.from('votes').select('submission_id, voter_id, approve').eq('group_id', id)
      setVotes(v ?? [])
    }
    return m
  }, [id])

  // Cargar y, si no hay misión hoy, pedirla a la IA
  useEffect(() => {
    load().then(async (m) => {
      if (m) return
      const { data, error } = await supabase.functions.invoke('generate-mission', { body: { group_id: id } })
      if (error || data?.error) return setMissionError(data?.error ?? error?.message ?? 'Error')
      load()
    })
  }, [id, load])

  // Realtime: envíos, votos, grupo (racha) y miembros
  useEffect(() => {
    const ch = supabase
      .channel(`group-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'submissions', filter: `group_id=eq.${id}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'votes', filter: `group_id=eq.${id}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'groups', filter: `id=eq.${id}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${id}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'missions', filter: `group_id=eq.${id}` }, () => load())
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [id, load])

  if (!group) return <Layout back="/"><p className="text-center text-ink/50">Cargando…</p></Layout>

  const streak = liveStreak(group)
  const nameOf = (uid: string) => members.find((m) => m.id === uid)?.display_name ?? 'Alguien'
  const mine = subs.find((s) => s.user_id === me)
  const approved = subs.filter((s) => s.status === 'approved').length
  const needed = Math.max(1, Math.ceil(members.length / 2))
  const inviteLink = `${window.location.origin}/join/${group.invite_code}`

  return (
    <Layout back="/">
      {/* Cabecera del grupo */}
      <section className="flex items-center gap-4">
        <span className="grid h-16 w-16 place-items-center rounded-2xl bg-sun/50 text-4xl">{group.emoji}</span>
        <div className="flex-1">
          <h2 className="font-display text-3xl font-extrabold leading-none">{group.name}</h2>
          <p className="text-sm text-ink/50">{members.length} miembro(s) · récord 🔥 {group.best_streak}</p>
        </div>
        <div className={`rounded-2xl px-4 py-2 text-center ${streak ? 'bg-brand text-white' : 'bg-ink/5 text-ink/40'}`}>
          <div className="text-2xl font-extrabold leading-none">🔥{streak}</div>
          <div className="text-[10px] font-bold uppercase">racha</div>
        </div>
      </section>

      {/* Invitar */}
      <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
        <button onClick={() => setShowInvite(!showInvite)} className="flex w-full items-center justify-between">
          <span className="font-bold">Invitar amigos</span>
          <span className="rounded-lg bg-ink px-3 py-1 font-mono text-lg tracking-widest text-white">{group.invite_code}</span>
        </button>
        {showInvite && (
          <div className="mt-4 flex flex-col items-center gap-3">
            <QRCodeSVG value={inviteLink} size={180} fgColor="#1d1b2e" />
            <button
              onClick={() => navigator.share ? navigator.share({ title: group.name, url: inviteLink }) : navigator.clipboard.writeText(inviteLink)}
              className="rounded-xl bg-sun px-4 py-2 text-sm font-bold"
            >
              Compartir enlace
            </button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {members.map((m) => (
            <span key={m.id} className="rounded-full bg-ink/5 px-3 py-1 text-sm">
              {m.display_name}{m.id === me && ' (tú)'}
            </span>
          ))}
        </div>
      </section>

      {/* Misión del día */}
      <section className="mt-4 rounded-3xl bg-ink p-5 text-white shadow-xl">
        <p className="text-xs font-bold uppercase tracking-widest text-sun">Misión de hoy</p>
        {!mission && !missionError && <p className="mt-3 animate-pulse text-white/70">✨ La IA está creando su misión…</p>}
        {missionError && <p className="mt-3 text-red-300">{missionError}</p>}
        {mission && (
          <>
            <div className="mt-2 flex items-start gap-3">
              <span className="text-4xl">{mission.emoji}</span>
              <div>
                <h3 className="font-display text-2xl font-extrabold leading-tight">{mission.title}</h3>
                <p className="mt-1 text-white/80">{mission.description}</p>
              </div>
            </div>
            <div className="mt-4">
              <div className="flex justify-between text-xs font-bold text-white/60">
                <span>{mission.completed_at ? '¡Misión cumplida! 🎉' : `${approved}/${needed} pruebas aprobadas para cumplirla`}</span>
                <span>{mission.kind === 'photo' ? '📸 Foto' : '💬 Respuesta'}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/15">
                <div className="h-full bg-sun transition-all" style={{ width: `${Math.min(100, (approved / needed) * 100)}%` }} />
              </div>
            </div>
            {!mine && <SubmitForm mission={mission} groupId={id} onDone={load} />}
          </>
        )}
      </section>

      {/* Pruebas y votos */}
      {mission && (
        <section className="mt-6">
          <h3 className="font-display text-xl font-extrabold">Pruebas del grupo</h3>
          {subs.length === 0 && <p className="mt-2 text-ink/50">Nadie ha enviado su prueba todavía. ¡Sé el primero!</p>}
          <ul className="mt-3 space-y-4">
            {subs.map((s) => (
              <SubmissionCard
                key={s.id}
                sub={s}
                author={nameOf(s.user_id)}
                me={me}
                others={members.length - 1}
                votes={votes.filter((v) => v.submission_id === s.id)}
                nameOf={nameOf}
                onVoted={load}
              />
            ))}
          </ul>
        </section>
      )}
    </Layout>
  )
}

function SubmitForm({ mission, groupId, onDone }: { mission: Mission; groupId: string; onDone: () => void }) {
  const { session } = useAuth()
  const [file, setFile] = useState<File | null>(null)
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      let photo_path: string | null = null
      if (file) {
        const ext = file.name.split('.').pop() || 'jpg'
        photo_path = `${groupId}/${mission.id}/${session!.user.id}-${Date.now()}.${ext}`
        const { error } = await supabase.storage.from('mission-photos').upload(photo_path, file, { contentType: file.type })
        if (error) throw error
      }
      const { error } = await supabase.from('submissions').insert({
        mission_id: mission.id,
        group_id: groupId,
        photo_path,
        answer_text: answer.trim() || null,
      })
      if (error) throw error
      onDone()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const ready = mission.kind === 'photo' ? !!file : !!answer.trim()

  return (
    <form onSubmit={submit} className="mt-5 space-y-3">
      {mission.kind === 'photo' ? (
        <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-white/30 p-4 text-center">
          {file ? (
            <img src={URL.createObjectURL(file)} alt="" className="mx-auto max-h-60 rounded-xl" />
          ) : (
            <span className="text-white/70">📸 Toca para tomar o subir tu foto</span>
          )}
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
      ) : null}
      <textarea
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        rows={mission.kind === 'photo' ? 1 : 3}
        maxLength={500}
        placeholder={mission.kind === 'photo' ? 'Comentario (opcional)' : 'Tu respuesta…'}
        className="w-full rounded-xl bg-white px-4 py-3 text-ink"
      />
      <button disabled={busy || !ready} className="w-full rounded-xl bg-brand py-3 font-display text-xl font-extrabold disabled:opacity-40">
        {busy ? 'Enviando…' : 'Enviar mi prueba'}
      </button>
      {error && <p className="text-sm text-red-300">{error}</p>}
    </form>
  )
}

function SubmissionCard({
  sub, author, me, others, votes, nameOf, onVoted,
}: {
  sub: Submission
  author: string
  me: string
  others: number
  votes: Vote[]
  nameOf: (id: string) => string
  onVoted: () => void
}) {
  const myVote = votes.find((v) => v.voter_id === me)
  const yes = votes.filter((v) => v.approve)
  const no = votes.filter((v) => !v.approve)
  const isMine = sub.user_id === me

  async function vote(approve: boolean) {
    await supabase.from('votes').upsert({ submission_id: sub.id, group_id: sub.group_id, voter_id: me, approve })
    onVoted()
  }

  const badge = {
    approved: 'bg-green-500 text-white',
    rejected: 'bg-red-500 text-white',
    pending: 'bg-sun text-ink',
  }[sub.status]
  const label = { approved: '✅ Válida', rejected: '❌ No válida', pending: '⏳ En votación' }[sub.status]

  return (
    <li className="overflow-hidden rounded-2xl bg-white shadow-sm">
      <div className="flex items-center justify-between px-4 py-3">
        <span className="font-bold">{author}{isMine && ' (tú)'}</span>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${badge}`}>{label}</span>
      </div>
      {sub.photo_path && <img src={photoUrl(sub.photo_path)} alt={`Prueba de ${author}`} className="max-h-96 w-full object-cover" />}
      {sub.answer_text && <p className="px-4 py-3 text-lg">“{sub.answer_text}”</p>}
      <div className="flex items-center gap-2 border-t border-ink/5 px-4 py-3">
        {isMine ? (
          <span className="text-sm text-ink/50">
            {others === 0 ? 'Eres el único del grupo: aprobada automáticamente.' : `Tus amigos están votando (${votes.length}/${others})`}
          </span>
        ) : (
          <>
            <button
              onClick={() => vote(true)}
              className={`flex-1 rounded-xl py-2 font-bold ${myVote?.approve === true ? 'bg-green-500 text-white' : 'bg-green-50 text-green-700'}`}
            >
              👍 Válida ({yes.length})
            </button>
            <button
              onClick={() => vote(false)}
              className={`flex-1 rounded-xl py-2 font-bold ${myVote?.approve === false ? 'bg-red-500 text-white' : 'bg-red-50 text-red-700'}`}
            >
              👎 No ({no.length})
            </button>
          </>
        )}
      </div>
      {votes.length > 0 && (
        <p className="px-4 pb-3 text-xs text-ink/40">
          {votes.map((v) => `${nameOf(v.voter_id)} ${v.approve ? '👍' : '👎'}`).join(' · ')}
        </p>
      )}
    </li>
  )
}
