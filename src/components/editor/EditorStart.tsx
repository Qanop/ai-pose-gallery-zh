import { ImagePlusIcon } from 'lucide-react'
import { type ReactNode, useRef } from 'react'
import { PicturePicker } from '@/components/light/PicturePicker'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { addFiles, addFromUrl } from '@/store/editorStore'
import type { ApiConfig } from '@/types/gallery'
import { DropArea } from './DropArea'
import { COMMAND } from './keys'
import { TOOLS } from './tools'

export function EditorStart({ config, notice }: { config: ApiConfig; notice?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <DropArea config={config} className="flex flex-col rounded-2xl md:min-h-[max(35rem,calc(100dvh-5rem))]">
      <div aria-hidden className="softbox pointer-events-none absolute inset-0 -z-10" />
      {notice && <div className="p-2.5">{notice}</div>}
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center">
        <p className="text-3xl font-semibold tracking-tight text-balance @3xl:text-5xl">{t('把照片放到灯下')}</p>
        <p className="mt-4 max-w-[52ch] text-pretty text-muted-foreground">{t('更换背景、修正局部、布光、特效与物体。每一步都会保存，原照片不变。')}</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2 [&_button]:min-h-12 [&_button]:rounded-xl [&_button]:px-5 [&_button]:text-[0.9375rem]">
          <input ref={input} type="file" accept="image/*" multiple className="hidden" aria-label={t('选择照片')} onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; void addFiles(config, files) }} />
          <Button className="font-semibold" onClick={() => input.current?.click()}><ImagePlusIcon />{t('选择照片')}</Button>
          <PicturePicker dark onPick={({ name, url }) => void addFromUrl(config, name, url)} />
        </div>
        <p className="mt-4 text-sm text-muted-foreground">{t('也可以拖入多张照片，或按 {key} 粘贴。', { key: `${COMMAND}V` })}</p>
      </div>
      <ul className="grid gap-x-6 gap-y-5 p-5 @lg:grid-cols-2 @3xl:p-8 @4xl:grid-cols-3">
        {TOOLS.map(({ id, label, note, icon: Icon }) => (
          <li key={id} className="flex items-start gap-3"><Icon className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.75} /><span className="min-w-0"><span className="block text-sm font-medium">{t(label)}</span><span className="block text-[0.8125rem] text-pretty text-muted-foreground">{t(note)}</span></span></li>
        ))}
      </ul>
    </DropArea>
  )
}
