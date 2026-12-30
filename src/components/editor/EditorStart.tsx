import { PhotoDrop } from '@/components/extractor/PhotoDrop'
import { PicturePicker } from '@/components/light/PicturePicker'
import { t } from '@/i18n'
import { addFromUrl } from '@/store/editorStore'
import type { ApiConfig } from '@/types/gallery'
import { TOOLS } from './tools'

export function EditorStart({ config }: { config: ApiConfig }) {
  return (
    <section className="@container grid gap-4 rounded-[22px] bg-muted p-4 sm:p-6">
      <div className="grid [&>button]:min-h-56 [&>button]:text-base"><PhotoDrop large label={t('点击或拖入照片，可多选')} fallbackName={t('照片')} onAdd={({ name, url }) => addFromUrl(config, name, url)} /></div>
      <div><PicturePicker onPick={({ name, url }) => void addFromUrl(config, name, url)} /></div>
      <ul className="grid gap-2 @lg:grid-cols-2 @4xl:grid-cols-4">
        {TOOLS.map(({ id, label, note, icon: Icon }) => (
          <li key={id} className="flex items-start gap-3 rounded-xl bg-background p-3"><Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" /><span className="min-w-0"><span className="block text-sm font-semibold">{t(label)}</span><span className="block text-xs text-muted-foreground">{t(note)}</span></span></li>
        ))}
      </ul>
    </section>
  )
}
