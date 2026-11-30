import type { ReactNode } from 'react'

export function EmptyState({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="mx-auto max-w-xs space-y-2 px-4 py-16 text-center">
      <p className="font-medium text-pastel-700">{title}</p>
      <p className="text-sm text-pastel-400">{children}</p>
    </div>
  )
}
