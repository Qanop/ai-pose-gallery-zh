import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { photoAspect, type SourcePhoto } from '@/lib/photoshoot'
import { photoName } from '@/lib/poseDescription'
import { fileToDataUrl, loadImage } from '@/services/aiShared'

export interface ReadPhotos {
  /** Name of a picture whose file name says nothing. */
  fallbackName: string
  /** Keeps a photo that will be downloaded again larger than a reference picture. */
  large?: boolean
  onAdd: (photo: SourcePhoto) => Promise<void>
}

/** Adds chosen, dropped or pasted pictures one after the other. */
export async function readPhotos(files: File[], { fallbackName, large, onAdd }: ReadPhotos) {
  try {
    for (const file of files.filter(({ type }) => type.startsWith('image/'))) {
      const url = await (large ? fileToDataUrl(file, 3072, 'image/jpeg') : fileToDataUrl(file))
      const { width, height } = await loadImage(url)
      await onAdd({ id: crypto.randomUUID(), name: photoName(file.name) || fallbackName, url, aspect: photoAspect(width, height), proposals: [] })
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('图片读取失败'))
  }
}
