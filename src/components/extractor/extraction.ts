import type { ReactNode } from 'react'
import type { Proposal } from '@/lib/photoshoot'
import type { ProposalCardProps } from './ProposalCard'
import type { ReadPhotos } from './readPhotos'

/** One uploaded picture with what can be done with it. */
export type ExtractItem = Omit<ProposalCardProps, 'canGenerate' | 'onZoom'>

/** Pictures of one kind that references are made from. */
export interface Extraction {
  title: string
  text: string
  /** Label of the field that takes pictures. */
  dropLabel: string
  loaded: boolean
  read: ReadPhotos
  items: ExtractItem[]
  /** First proposals for every picture without any. */
  all?: { requests: number; start: () => void }
  /** How the next pictures are added. */
  options?: ReactNode
}

/** What was saved from them. */
export interface Library {
  /** Also the name of the tab. */
  label: string
  count: number
  empty: { title: string; text: string }
  sheet: ReactNode
  panel: ReactNode
  action?: ReactNode
}

/** A saved proposal can still be chosen for the extra step, for instance its depth map. */
export const usable = ({ extra }: ExtractItem, proposal: Proposal) => !proposal.added || Boolean(extra && !extra.done(proposal))
