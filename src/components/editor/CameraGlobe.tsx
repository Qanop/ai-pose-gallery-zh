import { useId, useRef } from 'react'
import { t } from '@/i18n'
import { LEAST_RISE, MOST_RISE, MOST_TURN } from '@/lib/shootAngle'

const R = 88, C = 110
/** The globe is seen from a little above, so its lines give it depth. */
const LEAN = (14 * Math.PI) / 180
const rad = (degrees: number) => (degrees * Math.PI) / 180
function onGlobe(turn: number, rise: number) {
  const [a, b] = [rad(turn), rad(rise)]
  const [x, y, z] = [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)]
  return { x: C + R * x, y: C - R * (y * Math.cos(LEAN) - z * Math.sin(LEAN)), z: z * Math.cos(LEAN) + y * Math.sin(LEAN) }
}
const path = (points: { x: number; y: number }[]) => points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')
const range = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step)
const LINES = [...range(-90, 90, 30).map((turn) => path(range(-90, 90, 6).map((rise) => onGlobe(turn, rise)))), ...range(-60, 60, 30).map((rise) => path(range(-90, 90, 6).map((turn) => onGlobe(turn, rise))))]
/** Further than this the photo knows too little. */
const free = (most: number) => path([...range(-most, most, 5).map((turn) => onGlobe(turn, MOST_RISE)), ...range(-MOST_RISE, -LEAST_RISE, 5).map((rise) => onGlobe(most, -rise)), ...range(-most, most, 5).map((turn) => onGlobe(-turn, LEAST_RISE)), ...range(LEAST_RISE, MOST_RISE, 5).map((rise) => onGlobe(-most, rise))]) + 'Z'
const limit = (v: number, least: number, most: number) => Math.min(most, Math.max(least, v))

/** The person stands inside; the camera is dragged over the surface. */
export function CameraGlobe({ turn, rise, most = MOST_TURN, onChange }: { turn: number; rise: number; /** How far to the side. */ most?: number; onChange: (turn: number, rise: number) => void }) {
  const globe = useRef<SVGSVGElement>(null), shade = useId()
  const grab = useRef<{ x: number; y: number; turn: number; rise: number } | null>(null)
  const at = onGlobe(turn, rise), start = onGlobe(0, 0)
  return (
    <svg ref={globe} viewBox={`0 0 ${2 * C} ${2 * C}`} role="slider" tabIndex={0} aria-label={t('机位')} aria-valuenow={turn} aria-valuemin={-most} aria-valuemax={most} aria-valuetext={t('左右 {side}°，高度 {height}°', { side: turn, height: rise })}
      className="mx-auto block w-full max-w-72 cursor-grab touch-none rounded-2xl bg-background outline-none select-none focus-visible:ring-3 focus-visible:ring-ring active:cursor-grabbing"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); grab.current = { x: event.clientX, y: event.clientY, turn, rise } }}
      onPointerMove={(event) => {
        if (!grab.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
        const scale = (2 * C) / globe.current!.getBoundingClientRect().width / R
        onChange(Math.round(limit(grab.current.turn + ((event.clientX - grab.current.x) * scale * 180) / Math.PI, -most, most)), Math.round(limit(grab.current.rise - ((event.clientY - grab.current.y) * scale * 180) / Math.PI, LEAST_RISE, MOST_RISE)))
      }}
      onPointerUp={() => { grab.current = null }} onPointerCancel={() => { grab.current = null }}
      onDoubleClick={() => onChange(0, 0)}
      onKeyDown={(event) => { const by: Record<string, [number, number]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }, step = by[event.key]; if (step) { event.preventDefault(); onChange(limit(turn + step[0], -most, most), limit(rise + step[1], LEAST_RISE, MOST_RISE)) } }}>
      <defs><radialGradient id={shade} cx="0.38" cy="0.3" r="0.8"><stop stopColor="currentColor" stopOpacity="0.22" /><stop offset="1" stopColor="currentColor" stopOpacity="0.04" /></radialGradient></defs>
      <circle cx={C} cy={C} r={R} fill={`url(#${shade})`} stroke="currentColor" strokeOpacity="0.35" />
      <path d={free(most)} fill="#ffc266" fillOpacity="0.1" stroke="#ffc266" strokeOpacity="0.45" />
      <g fill="none" stroke="currentColor" strokeOpacity="0.2">{LINES.map((line) => <path key={line} d={line} />)}</g>
      <g fill="currentColor" fillOpacity="0.55"><circle cx={C} cy={C - 26} r="8" /><path d={`M${C - 13} ${C + 6}q0-21 13-21t13 21l-4 2v27h-18v-27z`} /></g>
      <path d={path(range(0, 1, 0.1).map((k) => onGlobe(turn * k, rise * k)))} fill="none" stroke="#ffc266" strokeWidth="2.5" strokeDasharray="4 4" />
      <circle cx={start.x} cy={start.y} r="4.5" fill="none" stroke="#ffc266" strokeWidth="2" />
      <g transform={`translate(${at.x} ${at.y})`}><circle r="17" fill="#ffc266" stroke="#241804" strokeWidth="1.5" /><rect x="-9" y="-5" width="18" height="12" rx="2.5" fill="#241804" /><rect x="-4" y="-8" width="8" height="4" rx="1" fill="#241804" /><circle cy="1" r="3.4" fill="#ffc266" /></g>
    </svg>
  )
}
