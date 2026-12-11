// Confeti ligero en canvas, sin dependencias.
const COLORS = ['#6957E8', '#FFCA65', '#FF7F78', '#6DD6B0', '#83B9F5']

export function fireConfetti(durationMs = 3500) {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999'
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')!
  const dpr = window.devicePixelRatio || 1
  const W = (canvas.width = window.innerWidth * dpr)
  const H = (canvas.height = window.innerHeight * dpr)

  const pieces = Array.from({ length: 180 }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3,
    y: H * 0.35,
    vx: (Math.random() - 0.5) * 22 * dpr,
    vy: (-Math.random() * 22 - 8) * dpr,
    size: (6 + Math.random() * 8) * dpr,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
  }))

  const start = performance.now()
  function frame(t: number) {
    const elapsed = t - start
    ctx.clearRect(0, 0, W, H)
    ctx.globalAlpha = Math.max(0, 1 - elapsed / durationMs)
    for (const p of pieces) {
      p.vy += 0.6 * dpr
      p.vx *= 0.99
      p.x += p.vx
      p.y += p.vy
      p.rot += p.vr
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillStyle = p.color
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    if (elapsed < durationMs) requestAnimationFrame(frame)
    else canvas.remove()
  }
  requestAnimationFrame(frame)
}

/** Lanza el confeti solo una vez por misión en este dispositivo. */
export function confettiOncePerMission(missionId: string) {
  const key = `zuno-confetti-${missionId}`
  try {
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1')
  } catch {
    /* sin storage: igual celebramos */
  }
  fireConfetti()
}
