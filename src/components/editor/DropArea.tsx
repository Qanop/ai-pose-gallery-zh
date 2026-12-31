import type { ReactNode } from 'react'
import { DropStage } from '@/components/common/DropStage'
import { t } from '@/i18n'
import { addFiles } from '@/store/editorStore'
import type { ApiConfig } from '@/types/gallery'

/** Photos can be dropped anywhere on the editor, or pasted. */
export const DropArea = ({ config, className, children }: { config: ApiConfig; className?: string; children: ReactNode }) =>
  <DropStage label={t('照片编辑台')} className={className} onFiles={(files) => void addFiles(config, files)}>{children}</DropStage>
