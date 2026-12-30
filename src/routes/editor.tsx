import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import { Editor } from '@/components/editor/Editor'
import { EditorStart } from '@/components/editor/EditorStart'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { t } from '@/i18n'
import { activePhoto, takeOverSwaps, useEditor } from '@/store/editorStore'
import { useSpaceModel } from '@/store/spaceWork'
import { useStudio } from '@/store/studioStore'

export const Route = createFileRoute('/editor')({ staticData: { title: '照片编辑台' }, component: EditorPage })

function EditorPage() {
  const { apiConfig, hydrated } = useStudio()
  const { state, loaded } = useEditor()
  const ready = useSpaceModel(apiConfig, 'swap')
  useEffect(() => { void takeOverSwaps().catch(() => {}) }, [])
  if (!hydrated || !loaded) return <Skeleton className="h-[calc(100dvh-5rem)] rounded-2xl" />
  const photo = activePhoto(state)
  const notice = !ready && (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-primary/15 py-2 pr-2 pl-4 text-sm">
      <p className="min-w-0 flex-1 basis-64 text-pretty">{t('AI 工具需要 ComfyUI 与 FLUX.2 klein 4B 模型。请在设置中选择 ComfyUI，并确认电脑已开机。即时特效、调整与裁剪不需要它。')}</p>
      <Button variant="ghost" className="bg-background" asChild><Link to="/settings">{t('打开设置')}</Link></Button>
    </div>
  )
  return (
    <>
      <h1 className="sr-only">{t('照片编辑台')}</h1>
      {photo ? <Editor config={apiConfig} state={state} photo={photo} ready={ready} notice={notice} /> : <EditorStart config={apiConfig} notice={notice} />}
    </>
  )
}
