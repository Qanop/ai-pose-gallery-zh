import { useEffect, useState } from 'react'
import { t } from '@/i18n'
import { drawnPicture, lightPicture, type ModelShot, pictureKey } from '@/lib/lightPicture'
import type { LightReading } from '@/lib/lightSetup'
import { cn } from '@/lib/utils'

/** The clay model in this light. The last picture stays until the next one is ready, so changing a setting does not flicker. */
export function LightModel({ light, shot = 'close', className }: { light: LightReading; shot?: ModelShot; className?: string }) {
  const key = pictureKey(light, shot)
  const [url, setUrl] = useState(() => drawnPicture(light, shot))
  useEffect(() => {
    let current = true
    void lightPicture(light, shot).then((next) => { if (current) setUrl(next) }).catch(() => {})
    return () => { current = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return <span role="img" aria-label={t('同一个泥塑人像在这种光下')} className={cn('block overflow-hidden bg-[#17181c]', className)}>{url && <img src={url} alt="" className="h-full w-full object-cover" />}</span>
}
