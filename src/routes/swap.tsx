import { createFileRoute, redirect } from '@tanstack/react-router'

/** The page became the photo editor. */
export const Route = createFileRoute('/swap')({ beforeLoad: () => { throw redirect({ to: '/editor', replace: true }) } })
