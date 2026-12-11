// Genera (o devuelve) la misión del día de un grupo usando OpenAI.
// La llave de OpenAI vive solo aquí, como secreto de la Edge Function.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const FALLBACK = [
  { title: 'Algo amarillo', description: 'Tómale una foto a algo amarillo que encuentres hoy.', kind: 'photo', emoji: '🟡' },
  { title: 'Tu vista ahora', description: 'Foto de lo que estás viendo en este momento.', kind: 'photo', emoji: '👀' },
  { title: 'Canción del día', description: '¿Qué canción describe tu día y por qué?', kind: 'question', emoji: '🎵' },
  { title: 'Comida local', description: 'Foto de algo típico salvadoreño que comas hoy.', kind: 'photo', emoji: '🫓' },
]

function todaySV() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/El_Salvador' }).format(new Date())
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  try {
    const { group_id } = await req.json()
    if (!group_id) return json({ error: 'group_id requerido' }, 400)

    const url = Deno.env.get('SUPABASE_URL')!
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

    const { data: userData } = await userClient.auth.getUser()
    const user = userData.user
    if (!user) return json({ error: 'No autenticado' }, 401)

    const { data: member } = await admin
      .from('group_members').select('user_id').eq('group_id', group_id).eq('user_id', user.id).maybeSingle()
    if (!member) return json({ error: 'No eres miembro de este grupo' }, 403)

    const today = todaySV()
    const { data: existing } = await admin
      .from('missions').select('*').eq('group_id', group_id).eq('mission_date', today).maybeSingle()
    if (existing) return json({ mission: existing })

    const [{ data: group }, { data: past }, { count }] = await Promise.all([
      admin.from('groups').select('name, vibe, streak').eq('id', group_id).single(),
      admin.from('missions').select('title, kind').eq('group_id', group_id).order('mission_date', { ascending: false }).limit(10),
      admin.from('group_members').select('*', { count: 'exact', head: true }).eq('group_id', group_id),
    ])

    let mission = FALLBACK[Math.floor(Math.random() * FALLBACK.length)]
    const apiKey = Deno.env.get('OPENAI_API_KEY')
    if (apiKey) {
      const prompt = `Eres el creador de retos de "Misión Diaria", una app donde grupos de amigos en El Salvador cumplen una misión al día.
Grupo: "${group?.name}". Descripción del grupo: "${group?.vibe || 'sin descripción'}". Miembros: ${count ?? 1}. Racha actual: ${group?.streak ?? 0} días.
Misiones recientes (no repitas): ${(past ?? []).map((p) => p.title).join(', ') || 'ninguna'}.
Crea UNA misión corta, divertida y verificable por los demás miembros. Puede ser:
- "photo": tomar una foto de algo concreto (ej. algo amarillo, tu desayuno, una pupusa, un perro en la calle).
- "question": responder una pregunta personal o creativa en texto.
Adáptala a los intereses del grupo. Debe poder cumplirse hoy, sin gastar dinero y de forma segura.
Responde SOLO JSON: {"title": "máx 6 palabras", "description": "1-2 frases claras de qué hay que hacer", "kind": "photo"|"question", "emoji": "un emoji"}`
      try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: Deno.env.get('OPENAI_MODEL') ?? 'gpt-4o-mini',
            response_format: { type: 'json_object' },
            temperature: 1,
            messages: [{ role: 'user', content: prompt }],
          }),
        })
        const out = await res.json()
        const parsed = JSON.parse(out.choices?.[0]?.message?.content ?? '{}')
        if (parsed.title && parsed.description && ['photo', 'question'].includes(parsed.kind)) {
          mission = {
            title: String(parsed.title).slice(0, 80),
            description: String(parsed.description).slice(0, 300),
            kind: parsed.kind,
            emoji: String(parsed.emoji || '🎯').slice(0, 8),
          }
        } else {
          console.error('Respuesta OpenAI inesperada', JSON.stringify(out).slice(0, 500))
        }
      } catch (e) {
        console.error('OpenAI falló, uso misión de respaldo', e)
      }
    }

    await admin.from('missions').upsert(
      { group_id, mission_date: today, ...mission },
      { onConflict: 'group_id,mission_date', ignoreDuplicates: true },
    )
    const { data: saved } = await admin
      .from('missions').select('*').eq('group_id', group_id).eq('mission_date', today).single()
    return json({ mission: saved })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
