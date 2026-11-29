import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../../shared/utils'

export type DropdownMenuItem = {
  key: string
  label: string
  destructive?: boolean
  confirmLabel?: string
  onSelect?: () => void
  items?: Array<DropdownMenuItem>
}

type Props = {
  trigger: ReactNode
  items: Array<DropdownMenuItem>
  ariaLabel?: string
}

type Position = {
  top: number
  left: number
}

export function DropdownMenu({ trigger, items, ariaLabel }: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const [position, setPosition] = useState<Position | null>(null)
  const [itemStack, setItemStack] = useState<Array<Array<DropdownMenuItem>>>([
    items,
  ])
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const currentItems = itemStack[itemStack.length - 1] ?? items

  const closeMenu = useCallback(() => {
    setIsOpen(false)
    setConfirmingKey(null)
  }, [])

  const openMenu = () => {
    const rect = triggerRef.current?.getBoundingClientRect()

    if (!rect) {
      return
    }

    setPosition({ top: rect.bottom + 4, left: rect.right })
    setItemStack([items])
    setConfirmingKey(null)
    setIsOpen(true)
  }

  const handleTriggerClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()

    if (isOpen) {
      closeMenu()
    } else {
      openMenu()
    }
  }

  const handleItemClick = (item: DropdownMenuItem) => {
    if (item.items) {
      setItemStack((stack) => [...stack, item.items as Array<DropdownMenuItem>])
      setConfirmingKey(null)
      return
    }

    if (item.confirmLabel && confirmingKey !== item.key) {
      setConfirmingKey(item.key)
      return
    }

    item.onSelect?.()
    closeMenu()
  }

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node

      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return
      }

      closeMenu()
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenu()
      }
    }

    const handleScroll = () => closeMenu()

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', handleScroll, true)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [isOpen, closeMenu])

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        onClick={handleTriggerClick}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        {trigger}
      </button>

      {isOpen && position
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{
                position: 'fixed',
                top: position.top,
                left: position.left,
                transform: 'translateX(-100%)',
              }}
              className="z-50 min-w-[180px] overflow-hidden rounded-md border border-pastel-300 bg-pastel-50 py-1 shadow-lg"
            >
              {currentItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  onClick={(event) => {
                    event.stopPropagation()
                    handleItemClick(item)
                  }}
                  className={cn(
                    'flex w-full items-center px-3 py-2 text-left text-xs text-pastel-600 transition-colors hover:bg-pastel-200',
                    {
                      'text-accent-pink-text hover:text-accent-pink-text':
                        item.destructive,
                    },
                  )}
                >
                  {item.confirmLabel && confirmingKey === item.key
                    ? item.confirmLabel
                    : item.label}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
