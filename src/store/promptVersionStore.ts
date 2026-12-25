import { t } from '@/i18n'
import { toast } from '@/lib/notifications'
import { type PromptVersion, recordVersion, saveVersion } from '@/lib/promptVersions'
import { createPersistedStore } from './persistedStore'

const versions = createPersistedStore<PromptVersion[]>('pose_atlas_prompt_versions_v1', [])

export const usePromptVersions = versions.use

const update = (change: (list: PromptVersion[]) => PromptVersion[]) =>
  versions.update(change).catch(() => { toast.error(t('提示词版本保存失败，请检查浏览器存储空间')) })
const stamp = () => ({ id: crypto.randomUUID(), createdAt: Date.now() })

export const recordPrompt = (scope: string, text: string) => update((list) => recordVersion(list, { ...stamp(), scope, text }))
export const savePrompt = (scope: string, text: string, name: string) => update((list) => saveVersion(list, { ...stamp(), scope, text, name }))
export const deletePrompt = (id: string) => update((list) => list.filter((item) => item.id !== id))
