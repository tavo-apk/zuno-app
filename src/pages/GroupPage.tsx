import { QRCodeSVG } from 'qrcode.react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { useAuth } from '../lib/auth'
import { confettiOncePerMission } from '../lib/confetti'
import { formatCountdown, liveStreak, msUntilMidnightSV, todaySV } from '../lib/streak'
import { supabase } from '../lib/supabase'
import type { Group, Mission, Profile, Submission, Vote } from '../lib/types'

const photoUrl = (path: string) => supabase.storage.from('mission-photos').getPublicUrl(path).data.publicUrl

export function GroupPage() {
  const { id = '' } = useParams()
  const { session } = useAuth()
  const navigate = useNavigate()
  const me = session!.user.id
  const [group, setGroup] = useState<Group | null>(null)
  const [members, setMembers] = useState<Profile[]>([])
  const [mission, setMission] = useState<Mission | null>(null)
  const [missionError, setMissionError] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [subs, setSubs] = useState<Submission[]>([])
  const [votes, setVotes] = useState<Vote[]>([])
  const [showInvite, setShowInvite] = useState(false)
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([])

  // Refs para leer nombres/pruebas actuales dentro de los handlers de Realtime
  const membersRef = useRef<Profile[]>([])
  const subsRef = useRef<Submission[]>([])
  membersRef.current = members
  subsRef.current = subs

  const nameOf = useCallback(
    (uid: string) => membersRef.current.find((m) => m.id === uid)?.display_name ?? 'Alguien',
    [],
  )

  const toast = useCallback((text: string) => {
    const tid = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-2), { id: tid, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== tid)), 4000)
  }, [])

  const load = useCallback(async () => {
    const [{ data: g }, { data: mem }, { data: m }] = await Promise.all([
      supabase.from('groups').select('*').eq('id', id).single(),
      supabase.from('group_members').select('user_id').eq('group_id', id),
      supabase.from('missions').select('*').eq('group_id', id).eq('mission_date', todaySV()).maybeSingle(),
    ])
    if (!g) {
      // El grupo fue eliminado o ya no eres miembro
      navigate('/', { replace: true })
      return undefined
    }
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
      if (m !== null) return // ya hay misión, o el grupo ya no existe
      setGenerating(true)
      const { data, error } = await supabase.functions.invoke('generate-mission', { body: { group_id: id } })
      setGenerating(false)
      if (error || data?.error) return setMissionError(data?.error ?? error?.message ?? 'Error')
      load()
    })
  }, [id, load])

  // 🎉 Confeti cuando el grupo cumple la misión
  useEffect(() => {
    if (mission?.completed_at) confettiOncePerMission(`${mission.id}-${mission.completed_at}`)
  }, [mission?.id, mission?.completed_at])

  // Realtime: envíos, votos, grupo (racha) y miembros
  useEffect(() => {
    const ch = supabase
      .channel(`group-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'submissions', filter: `group_id=eq.${id}` }, (p) => {
        const row = p.new as Partial<Submission>
        if (p.eventType === 'INSERT' && row.user_id !== me) toast(`📸 ${nameOf(row.user_id!)} subió su prueba`)
        if (p.eventType === 'UPDATE' && row.status === 'approved' && (p.old as Partial<Submission>)?.status !== 'approved')
          toast(`✅ ${row.user_id === me ? 'Tu prueba' : 'La prueba de ' + nameOf(row.user_id!)} fue aprobada`)
        if (p.eventType === 'UPDATE' && row.status === 'rejected') toast(`❌ ${row.user_id === me ? 'Tu prueba' : 'La prueba de ' + nameOf(row.user_id!)} fue rechazada`)
        load()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'votes', filter: `group_id=eq.${id}` }, (p) => {
        const v = p.new as Partial<Vote>
        if ((p.eventType === 'INSERT' || p.eventType === 'UPDATE') && v.voter_id !== me) {
          const author = subsRef.current.find((s) => s.id === v.submission_id)?.user_id
          const target = author === me ? 'tu prueba' : `la prueba de ${author ? nameOf(author) : 'alguien'}`
          toast(`${v.approve ? '👍' : '👎'} ${nameOf(v.voter_id!)} votó ${target}`)
        }
        load()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'groups', filter: `id=eq.${id}` }, () => load())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_members', filter: `group_id=eq.${id}` }, () => {
        toast('👋 ¡Alguien nuevo se unió al grupo!')
        load()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'missions', filter: `group_id=eq.${id}` }, (p) => {
        if ((p.new as Partial<Mission>)?.completed_at && !(p.old as Partial<Mission>)?.completed_at) toast('🎉 ¡Misión cumplida! La racha sube')
        load()
      })
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [id, load, me, toast])

  if (!group) return <Layout back="/"><p className="text-center text-ink/50">Cargando…</p></Layout>

  const streak = liveStreak(group)
  const mine = subs.find((s) => s.user_id === me)
  const approved = subs.filter((s) => s.status === 'approved').length
  const needed = Math.max(2, members.length)
  const alone = members.length < 2
  // Cumplida solo si el servidor la marcó y de verdad TODOS tienen su prueba aprobada
  const completed = !!mission?.completed_at && !alone && approved >= members.length
  const inviteLink = `${window.location.origin}/join/${group.invite_code}`
  const isCreator = group.created_by === me

  async function deleteGroup() {
    if (!confirm(`¿Eliminar "${group!.name}"? Se borrarán las misiones, fotos y la racha para todos. No se puede deshacer.`)) return
    // Borrar fotos del grupo (carpetas: grupo/misión/archivo)
    const bucket = supabase.storage.from('mission-photos')
    const { data: folders } = await bucket.list(id)
    for (const f of folders ?? []) {
      const { data: files } = await bucket.list(`${id}/${f.name}`)
      if (files?.length) await bucket.remove(files.map((x) => `${id}/${f.name}/${x.name}`))
    }
    const { error } = await supabase.from('groups').delete().eq('id', id)
    if (error) return alert(error.message)
    navigate('/', { replace: true })
  }

  return (
    <Layout back="/">
      {/* Avisos en vivo */}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-50 mx-auto flex max-w-md flex-col gap-2 px-4">
        {toasts.map((t) => (
          <div key={t.id} className="animate-[toastIn_.25s_ease-out] rounded-2xl bg-ink px-4 py-3 font-semibold text-white shadow-lg">
            {t.text}
          </div>
        ))}
      </div>

      {/* Cabecera del grupo */}
      <section className="flex items-center gap-4">
        <span className="grid h-16 w-16 place-items-center rounded-2xl bg-brand/10 text-4xl">{group.emoji}</span>
        <div className="flex-1">
          <h2 className="font-display text-3xl font-bold leading-none">{group.name}</h2>
          <p className="text-sm text-ink/50">{members.length} miembro(s) · récord 🔥 {group.best_streak}</p>
        </div>
        <div className={`rounded-2xl px-4 py-2 text-center ${streak ? 'bg-sun text-ink' : 'bg-ink/5 text-ink/40'}`}>
          <div className="text-2xl font-bold leading-none">🔥{streak}</div>
          <div className="text-[10px] font-bold uppercase">racha</div>
        </div>
      </section>

      {/* Invitar */}
      <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
        <button onClick={() => setShowInvite(!showInvite)} className="flex w-full items-center justify-between">
          <span className="font-bold">Invitar amigos</span>
          <span className="rounded-lg bg-brand px-3 py-1 font-mono text-lg tracking-widest text-white">{group.invite_code}</span>
        </button>
        {showInvite && (
          <div className="mt-4 flex flex-col items-center gap-3">
            <QRCodeSVG value={inviteLink} size={180} fgColor="#6957E8" />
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
      <section className="mt-4 rounded-3xl bg-brand p-5 text-white shadow-xl shadow-brand/30">
        <p className="text-xs font-bold uppercase tracking-widest text-sky">🎯 Misión de hoy</p>
        {!mission && !missionError && (
          <p className="mt-3 animate-pulse text-white/70">{generating ? '✨ La IA está creando su misión…' : 'Cargando misión…'}</p>
        )}
        {missionError && <p className="mt-3 text-red-300">{missionError}</p>}
        {mission && (
          <>
            <div className="mt-2 flex items-start gap-3">
              <span className="text-4xl">{mission.emoji}</span>
              <div>
                <h3 className="font-display text-2xl font-bold leading-tight">{mission.title}</h3>
                <p className="mt-1 text-white/80">{mission.description}</p>
              </div>
            </div>
            <div className="mt-4">
              <div className="flex justify-between text-xs font-bold text-white/60">
                <span>{completed ? '¡Misión cumplida! 🎉' : `${approved}/${needed} integrantes cumplieron (deben cumplir todos)`}</span>
                <span>{mission.kind === 'photo' ? '📸 Foto' : '💬 Respuesta'}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/15">
                <div className="h-full bg-mint transition-all" style={{ width: `${Math.min(100, (approved / needed) * 100)}%` }} />
              </div>
            </div>
            {alone && (
              <div className="mt-4 rounded-2xl bg-white/15 p-3 text-sm">
                👥 <b>Invita al menos a 1 amigo</b> para poder cumplir la misión: tus amigos son quienes validan tu prueba.
                <button onClick={() => setShowInvite(true)} className="ml-2 rounded-lg bg-sun px-2 py-1 text-xs font-bold text-ink">
                  Invitar
                </button>
              </div>
            )}
            {!mine && <SubmitForm mission={mission} groupId={id} onDone={load} />}
          </>
        )}
      </section>

      {/* Quién falta */}
      {mission && !completed && members.length > 1 && (
        <MissingMembers members={members} subs={subs} me={me} groupName={group.name} missionTitle={mission.title} />
      )}

      {/* Pruebas y votos */}
      {mission && (
        <section className="mt-6">
          <h3 className="font-display text-xl font-bold">Pruebas del grupo</h3>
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

      {isCreator && (
        <button
          onClick={deleteGroup}
          className="mt-10 w-full rounded-xl border-2 border-coral/40 py-3 text-sm font-bold text-coral"
        >
          🗑️ Eliminar grupo
        </button>
      )}
    </Layout>
  )
}

function MissingMembers({
  members, subs, me, groupName, missionTitle,
}: {
  members: Profile[]
  subs: Submission[]
  me: string
  groupName: string
  missionTitle: string
}) {
  const [left, setLeft] = useState(msUntilMidnightSV())
  useEffect(() => {
    const t = setInterval(() => setLeft(msUntilMidnightSV()), 30_000)
    return () => clearInterval(t)
  }, [])

  const statusOf = (uid: string) => subs.find((s) => s.user_id === uid)?.status
  const missing = members.filter((m) => statusOf(m.id) !== 'approved')
  if (missing.length === 0) return null

  const names = missing.map((m) => (m.id === me ? 'tú' : m.display_name))
  const text = `🎯 ${groupName}: falta${missing.length > 1 ? 'n' : ''} ${names.join(', ')} para cumplir la misión "${missionTitle}". ¡Quedan ${formatCountdown(left)} para no romper la racha! 🔥 ${window.location.origin}`

  return (
    <section className="mt-4 rounded-2xl border-2 border-coral/30 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg font-bold">Faltan {missing.length}</h3>
        <span className="rounded-full bg-coral/15 px-3 py-1 text-sm font-bold text-coral">⏳ quedan {formatCountdown(left)}</span>
      </div>
      <ul className="mt-2 flex flex-wrap gap-2">
        {missing.map((m) => {
          const st = statusOf(m.id)
          return (
            <li key={m.id} className="rounded-full bg-ink/5 px-3 py-1 text-sm">
              {m.id === me ? 'Tú' : m.display_name}{' '}
              <span className="text-ink/50">
                {st === 'pending' ? '· en votación ⏳' : st === 'rejected' ? '· rechazada ❌' : '· sin enviar'}
              </span>
            </li>
          )
        })}
      </ul>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noreferrer"
        className="mt-3 block rounded-xl bg-mint py-2 text-center font-bold text-ink"
      >
        📲 Recordarles por WhatsApp
      </a>
    </section>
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
      <button disabled={busy || !ready} className="w-full rounded-xl bg-coral py-3 font-display text-xl font-bold disabled:opacity-40">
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

  const [retrying, setRetrying] = useState(false)

  async function retry() {
    setRetrying(true)
    if (sub.photo_path) await supabase.storage.from('mission-photos').remove([sub.photo_path])
    const { error } = await supabase.from('submissions').delete().eq('id', sub.id)
    setRetrying(false)
    if (error) return alert(error.message)
    onVoted()
  }

  async function vote(approve: boolean) {
    await supabase.from('votes').upsert({ submission_id: sub.id, group_id: sub.group_id, voter_id: me, approve })
    onVoted()
  }

  const badge = {
    approved: 'bg-mint text-ink',
    rejected: 'bg-coral text-white',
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
        {isMine && sub.status === 'rejected' ? (
          <button
            onClick={retry}
            disabled={retrying}
            className="w-full rounded-xl bg-coral py-2 font-bold text-white disabled:opacity-50"
          >
            {retrying ? 'Borrando…' : '🔁 Intentar de nuevo'}
          </button>
        ) : isMine ? (
          <span className="text-sm text-ink/50">
            {others === 0 ? 'Esperando a que alguien se una al grupo para votar ⏳' : `Tus amigos están votando (${votes.length}/${others})`}
          </span>
        ) : (
          <>
            <button
              onClick={() => vote(true)}
              className={`flex-1 rounded-xl py-2 font-bold ${myVote?.approve === true ? 'bg-mint text-ink' : 'bg-mint/15 text-ink'}`}
            >
              👍 Válida ({yes.length})
            </button>
            <button
              onClick={() => vote(false)}
              className={`flex-1 rounded-xl py-2 font-bold ${myVote?.approve === false ? 'bg-coral text-white' : 'bg-coral/15 text-ink'}`}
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
