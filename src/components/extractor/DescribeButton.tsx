import { LoaderCircleIcon, ScanTextIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'

interface Props {
  busy: boolean
  /** There is a description already, which a new one replaces. */
  filled: boolean
  onClick: () => void
}

/** Lets the model on ComfyUI write the description. */
export function DescribeButton({ busy, filled, onClick }: Props) {
  return (
    <Button size="sm" variant="outline" disabled={busy} onClick={onClick}>
      {busy ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : <ScanTextIcon />}
      {busy ? t('正在描述…') : filled ? t('重新描述') : t('自动描述')}
    </Button>
  )
}
