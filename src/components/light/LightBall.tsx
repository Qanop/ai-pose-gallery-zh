import { useEffect, useRef } from 'react'
import { t } from '@/i18n'
import { lightBall } from '@/lib/lightBall'
import type { LightReading } from '@/lib/lightSetup'
import { cn } from '@/lib/utils'

const SIZE = 160

/** Where light and shadow fall, without a person: the same gray ball in every setup. */
export function LightBall({ light, className }: { light: LightReading; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const pen = canvas.current?.getContext('2d')
    if (!pen) return
    const picture = pen.createImageData(SIZE, SIZE)
    picture.data.set(lightBall(light, SIZE).data)
    pen.putImageData(picture, 0, 0)
  }, [light])
  return <canvas ref={canvas} width={SIZE} height={SIZE} role="img" aria-label={t('灰球：光与影落在哪里')} className={cn('block aspect-square', className)} />
}
