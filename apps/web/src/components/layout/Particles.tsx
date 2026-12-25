import { useEffect, useRef } from 'react'
import { useTheme } from '@/store/ThemeProvider'

interface Particle {
  x: number
  y: number
  radius: number
  vx: number
  vy: number
  phase: number
  alpha: number
}

export function Particles() {
  const { prefs, effectiveReducedMotion } = useTheme()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const enabled = prefs.particles && !effectiveReducedMotion && !prefs.lowPerformance
  const theme = prefs.theme

  useEffect(() => {
    if (!enabled) return
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let width = window.innerWidth
    let height = window.innerHeight
    let frame = 0
    const count = theme === 'prism' ? 52 : theme === 'nexus' ? 34 : 24
    const color = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#2de2c4'

    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random(),
      y: Math.random(),
      radius: theme === 'prism' ? 0.7 + Math.random() * 1.9 : 0.5 + Math.random() * 1.3,
      vx: (Math.random() - 0.5) * 0.00009,
      vy: -(0.000035 + Math.random() * 0.00011),
      phase: Math.random() * Math.PI * 2,
      alpha: 0.16 + Math.random() * 0.34,
    }))

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    let last = performance.now()
    const draw = (now: number) => {
      const delta = Math.min(48, now - last)
      last = now
      context.clearRect(0, 0, width, height)
      context.fillStyle = color
      for (const particle of particles) {
        particle.x += particle.vx * delta
        particle.y += particle.vy * delta
        if (particle.y < -0.03) {
          particle.y = 1.03
          particle.x = Math.random()
        }
        if (particle.x < -0.03) particle.x = 1.03
        if (particle.x > 1.03) particle.x = -0.03
        context.globalAlpha = particle.alpha * (0.6 + 0.4 * Math.sin(now * 0.0009 + particle.phase))
        context.beginPath()
        context.arc(particle.x * width, particle.y * height, particle.radius, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
      if (document.visibilityState === 'visible') {
        frame = window.requestAnimationFrame(draw)
      }
    }
    frame = window.requestAnimationFrame(draw)

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        last = performance.now()
        window.cancelAnimationFrame(frame)
        frame = window.requestAnimationFrame(draw)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, theme])

  if (!enabled) return null
  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
}
