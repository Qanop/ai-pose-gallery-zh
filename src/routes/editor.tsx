import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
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
  if (!hydrated || !loaded) return <Skeleton className="h-[540px] rounded-[22px]" />
  const photo = activePhoto(state)
  return (
    <>
      <PageHeader title={t('照片编辑台')} description={t('更换背景、修正局部、布光、特效与物体。每一步都会保存，原照片不变。')} />
      {!ready && (
        <div className="flex flex-wrap items-center gap-3 rounded-[22px] bg-amber-500/15 p-4 text-sm">
          <p className="min-w-0 flex-1 basis-64">{t('AI 工具需要 ComfyUI 与 FLUX.2 klein 4B 模型。请在设置中选择 ComfyUI，并确认电脑已开机。即时特效、调整与裁剪不需要它。')}</p>
          <Button size="sm" variant="outline" asChild><Link to="/settings">{t('打开设置')}</Link></Button>
        </div>
      )}
      {photo ? <Editor config={apiConfig} state={state} photo={photo} ready={ready} /> : <EditorStart config={apiConfig} />}
    </>
  )
}
