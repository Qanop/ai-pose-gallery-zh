import { useEffect, useMemo, useState } from 'react'
import { t } from '@/i18n'
import type { LightSetup } from '@/lib/lightSetup'
import { toast } from '@/lib/notifications'
import { applyEdit, type Edit, type Look, measureLook, scaleEdit, suggestEdit } from '@/lib/photoLook'
import { spaceService } from '@/store/spaceWork'

const PREVIEW = 900

function usePixels(url: string | undefined) {
  const [found, setFound] = useState<{ url: string; image: ImageData; look: Look }>()
  useEffect(() => {
    let current = true
    if (url) void spaceService().then(({ pixels }) => pixels(url, PREVIEW)).then((image) => { if (current) setFound({ url, image, look: measureLook(image) }) }).catch(() => {})
    return () => { current = false }
  }, [url])
  return found?.url === url ? found : undefined
}

async function download(url: string, edit: Edit, name: string) {
  const { pixels } = await spaceService()
  const { data, width, height } = applyEdit(await pixels(url), edit)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const image = new ImageData(width, height)
  image.data.set(data)
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.95) })
  if (!blob) throw new Error('No image')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'photo'}.jpg`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** The own photo with calculated corrections. */
export function usePhotoFix(setup: LightSetup | undefined) {
  const mine = setup?.mine
  const goalLook = usePixels(mine && setup?.url)
  const photo = usePixels(mine?.url)
  const [saving, setSaving] = useState(false)
  const [mineFace, goalFace] = [mine?.reading?.face, setup?.reading?.face]
  const suggested = useMemo(() => (photo && goalLook ? suggestEdit(photo.look, goalLook.look, mineFace !== undefined && goalFace !== undefined ? { mine: mineFace, goal: goalFace } : undefined) : undefined), [photo, goalLook, mineFace, goalFace])
  const edit = mine?.edit ?? suggested, strength = mine?.strength ?? 0
  const shown = useMemo(() => edit && scaleEdit(edit, strength), [edit, strength])
  const save = () => {
    if (!setup || !mine || !shown) return
    setSaving(true)
    void download(mine.url, shown, `${setup.name} fix`).catch((error) => toast.error(t('下载失败：{reason}', { reason: error instanceof Error ? error.message : String(error) }))).finally(() => setSaving(false))
  }
  return { photo, shown, saving, save }
}
