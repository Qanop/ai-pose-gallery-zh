import { useRef } from 'react'
import { t } from '@/i18n'
import type { Lamp } from '@/lib/studioLight'

const R = 92, C = 110
/** The middle is right above the person, the outer edge below their knees. */
const LOWEST = -30
const reach = (height: number) => ((90 - height) / (90 - LOWEST)) * R
const spot = ({ side, height }: Pick<Lamp, 'side' | 'height'>) => { const a = (side * Math.PI) / 180, r = reach(height); return { x: C + Math.sin(a) * r, y: C + Math.cos(a) * r } }

/** The studio from above: the person in the middle, the camera at the bottom, and all lamps, to be dragged anywhere around. */
export function LampPlan({ lamps, picked, onPick, onMove }: { lamps: Lamp[]; picked?: string; onPick: (id: string) => void; onMove: (id: string, side: number, height: number) => void }) {
  const plan = useRef<SVGSVGElement>(null)
  const move = (event: React.PointerEvent, id: string) => {
    const box = plan.current!.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * 2 * C - C, y = ((event.clientY - box.top) / box.height) * 2 * C - C
    onMove(id, Math.round((Math.atan2(x, y) * 180) / Math.PI), Math.round(Math.max(LOWEST, 90 - (Math.min(R, Math.hypot(x, y)) / R) * (90 - LOWEST))))
  }
  return (
    <svg ref={plan} viewBox={`0 0 ${2 * C} ${2 * C}`} className="mx-auto block w-full max-w-72 touch-none rounded-2xl bg-background select-none" role="group" aria-label={t('灯（从上方看）')}>
      <defs>{lamps.map((lamp, i) => { const { x, y } = spot(lamp); return <linearGradient key={lamp.id} id={`lamp-${i}`} gradientUnits="userSpaceOnUse" x1={x} y1={y} x2={C} y2={C}><stop stopColor={lamp.color} stopOpacity={Math.min(0.75, 0.2 + lamp.power / 250)} /><stop offset="1" stopColor={lamp.color} stopOpacity="0" /></linearGradient> })}</defs>
      <g fill="none" stroke="currentColor" className="text-muted-foreground/40">
        <circle cx={C} cy={C} r={R} /><circle cx={C} cy={C} r={reach(0)} strokeDasharray="3 4" /><circle cx={C} cy={C} r={reach(45)} strokeDasharray="3 4" />
      </g>
      <g className="fill-muted-foreground text-[8px]"><text x={C} y="12" textAnchor="middle">{t('身后')}</text><text x={C + 3} y={C - reach(0) + 9}>0°</text><text x={C + 3} y={C - reach(45) + 9}>45°</text></g>
      {lamps.map((lamp, i) => { const { x, y } = spot(lamp), a = Math.atan2(C - y, C - x), wide = 0.3 + lamp.soft / 260, far = Math.max(18, Math.hypot(C - x, C - y) + 6); return <path key={lamp.id} fill={`url(#lamp-${i})`} d={`M${x} ${y}L${x + Math.cos(a - wide) * far} ${y + Math.sin(a - wide) * far}L${x + Math.cos(a + wide) * far} ${y + Math.sin(a + wide) * far}Z`} /> })}
      {/* The person looks at the camera. */}
      <g className="fill-foreground/80"><ellipse cx={C} cy={C} rx="15" ry="7" /><circle cx={C} cy={C + 1} r="6.5" className="fill-foreground" /></g>
      <g className="fill-muted-foreground"><rect x={C - 9} y={2 * C - 14} width="18" height="11" rx="2" /><rect x={C - 4} y={2 * C - 18} width="8" height="5" rx="1" /></g>
      {lamps.map((lamp, i) => {
        const { x, y } = spot(lamp)
        return (
          <g key={lamp.id} role="slider" tabIndex={0} aria-label={t('灯 {n}', { n: i + 1 })} aria-valuenow={lamp.side} aria-valuetext={t('左右 {side}°，高度 {height}°', { side: lamp.side, height: lamp.height })} className="cursor-grab outline-none active:cursor-grabbing [&:focus-visible>circle:first-child]:stroke-ring"
            onFocus={() => onPick(lamp.id)}
            onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); onPick(lamp.id) }}
            onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event, lamp.id) }}
            onKeyDown={(event) => { const by: Record<string, [number, number]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }, step = by[event.key]; if (step) { event.preventDefault(); onMove(lamp.id, ((lamp.side + step[0] + 540) % 360) - 180, Math.min(90, Math.max(LOWEST, lamp.height + step[1]))) } }}>
            <circle cx={x} cy={y} r="13" fill="transparent" stroke={lamp.id === picked ? '#10b981' : 'transparent'} strokeWidth="2.5" />
            <circle cx={x} cy={y} r="9" fill={lamp.color} stroke="#0008" />
            <text x={x} y={y + 3.2} textAnchor="middle" className="pointer-events-none fill-black text-[9px] font-bold">{i + 1}</text>
          </g>
        )
      })}
    </svg>
  )
}
