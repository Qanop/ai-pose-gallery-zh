import { ImagesIcon } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { poseName, t } from '@/i18n'
import { idbRead } from '@/lib/idbStorage'
import { cn } from '@/lib/utils'
import { type Shot, shotImageKey } from '@/lib/photoshoot'
import { useMyScenes, usePhotoshoot, useShotImage } from '@/store/photoshootStore'
import { blobToDataUrl } from '@/services/aiGenerator'

export interface PickedPicture { name: string; url: string }

function ShotTile({ shot, name, onPick }: { shot: Shot; name: string; onPick: () => void }) {
  const { url } = useShotImage(shot.id)
  return <Tile name={name} url={url} onPick={onPick} />
}
function Tile({ name, url, onPick }: { name: string; url: string; onPick: () => void }) {
  return (
    <button type="button" aria-label={t('选用：{name}', { name })} onClick={onPick} className="aspect-3/4 overflow-hidden rounded-lg bg-muted ring-2 ring-transparent transition hover:ring-primary focus-visible:ring-primary">
      {url && <img src={url} alt={name} className="h-full w-full object-cover" />}
    </button>
  )
}

/** The newest ones are enough to choose from. */
const SHOWN = 40

/** Burst shots and backgrounds that are in this browser already. */
export function PicturePicker({ dark, onPick }: { /** For the photo editor, which is always dark. */ dark?: boolean; onPick: (picture: PickedPicture) => void }) {
  const [open, setOpen] = useState(false)
  const { state: { shots, sets } } = usePhotoshoot()
  const { state: scenes } = useMyScenes()
  if (!shots.length && !scenes.length) return null
  const pick = (picture: PickedPicture) => { setOpen(false); onPick(picture) }
  // The group knows the name in the language of the interface.
  const nameOf = (shot: Shot) => { const pose = sets.find((set) => set.id === shot.setId)?.poses.find((item) => item.id === shot.poseId); return (pose ? poseName(pose) : shot.poseName) || t('照片') }
  const pickShot = async (shot: Shot) => {
    const blob = await idbRead<Blob>(shotImageKey(shot.id))
    if (blob) pick({ name: nameOf(shot), url: await blobToDataUrl(blob) })
  }
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}><ImagesIcon />{t('从成片或背景库选择')}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={cn('max-h-[85dvh] overflow-y-auto sm:max-w-2xl', dark && 'dark bg-popover text-popover-foreground')}>
          <DialogHeader>
            <DialogTitle>{t('从成片或背景库选择')}</DialogTitle>
            <DialogDescription>{t('连拍的成片在前，背景库在后。')}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {open && shots.slice(0, SHOWN).map((shot) => <ShotTile key={shot.id} shot={shot} name={nameOf(shot)} onPick={() => void pickShot(shot)} />)}
            {open && scenes.map((scene) => <Tile key={scene.id} name={scene.name} url={scene.url} onPick={() => pick({ name: scene.name, url: scene.url })} />)}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
