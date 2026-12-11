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
