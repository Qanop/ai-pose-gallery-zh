import { Maximize2Icon } from 'lucide-react'
import { t } from '@/i18n'

/** On a picture that is a choice itself. */
export const ZoomButton = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <button type="button" aria-label={t('放大：{name}', { name })} title={t('放大')} onClick={onClick} className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full bg-black/60 text-white transition outline-none hover:bg-black/85 focus-visible:ring-3 focus-visible:ring-ring"><Maximize2Icon className="size-4" /></button>
)
