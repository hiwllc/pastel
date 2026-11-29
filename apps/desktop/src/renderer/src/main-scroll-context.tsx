import { createContext, type RefObject, useContext } from 'react'

export const MainScrollContext =
  createContext<RefObject<HTMLElement | null> | null>(null)

export function useMainScrollRef(): RefObject<HTMLElement | null> {
  const context = useContext(MainScrollContext)

  if (!context) {
    throw new Error(
      'useMainScrollRef must be used within a MainScrollContext.Provider',
    )
  }

  return context
}
