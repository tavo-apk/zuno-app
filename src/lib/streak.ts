import type { Group } from './types'

export function todaySV() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/El_Salvador' }).format(new Date())
}

function yesterdaySV() {
  const d = new Date(todaySV() + 'T12:00:00')
  d.setDate(d.getDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** La racha solo cuenta si el grupo cumplió hoy o ayer. */
export function liveStreak(g: Pick<Group, 'streak' | 'last_completed_date'>) {
  if (!g.last_completed_date) return 0
  return g.last_completed_date >= yesterdaySV() ? g.streak : 0
}

/** Milisegundos que faltan para la medianoche en El Salvador (UTC−6, sin horario de verano). */
export function msUntilMidnightSV() {
  const nowSV = Date.now() - 6 * 3600_000
  const dayMs = 24 * 3600_000
  return dayMs - (nowSV % dayMs)
}

export function formatCountdown(ms: number) {
  const h = Math.floor(ms / 3600_000)
  const m = Math.floor((ms % 3600_000) / 60_000)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}
