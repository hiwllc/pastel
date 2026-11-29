import {
  type KeyboardEvent as ReactKeyboardEvent,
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
  input?: DropdownMenuInput
}

export type DropdownMenuInput = {
  placeholder: string
  onSubmit: (value: string) => void
}

type Props = {
  trigger: ReactNode
  items: Array<DropdownMenuItem>
  ariaLabel?: string
  // 'top' abre o menu acima do gatilho — pra gatilhos no fundo da tela (Player)
  placement?: 'bottom' | 'top'
}

type Position = {
  // Exatamente um dos dois: `top` quando abre pra baixo, `bottom` quando abre pra cima
  top?: number
  bottom?: number
  left: number
}

export function DropdownMenu({
  trigger,
  items,
  ariaLabel,
  placement = 'bottom',
}: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const [position, setPosition] = useState<Position | null>(null)
  const [itemStack, setItemStack] = useState<Array<Array<DropdownMenuItem>>>([
    items,
  ])
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null)
  const [activeInput, setActiveInput] = useState<DropdownMenuInput | null>(null)
  const [inputValue, setInputValue] = useState('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const currentItems = itemStack[itemStack.length - 1] ?? items

  const closeMenu = useCallback(() => {
    setIsOpen(false)
    setConfirmingKey(null)
    setActiveInput(null)
    setInputValue('')
  }, [])

  const openMenu = () => {
    const rect = triggerRef.current?.getBoundingClientRect()

    if (!rect) {
      return
    }

    setPosition(
      placement === 'top'
        ? { bottom: window.innerHeight - rect.top + 4, left: rect.right }
        : { top: rect.bottom + 4, left: rect.right },
    )
    setItemStack([items])
    setConfirmingKey(null)
    setActiveInput(null)
    setInputValue('')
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
    if (item.input) {
      setActiveInput(item.input)
      setInputValue('')
      setConfirmingKey(null)
      return
    }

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

  // stopPropagation é obrigatório: eventos do portal sobem pela árvore React até
  // o TrackCard, cujo onKeyDown trata Enter/Espaço como "tocar faixa"
  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation()

    if (event.key === 'Escape') {
      closeMenu()
      return
    }

    if (event.key === 'Enter') {
      event.preventDefault()
      const value = inputValue.trim()

      if (!value || !activeInput) {
        return
      }

      activeInput.onSubmit(value)
      closeMenu()
    }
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
                bottom: position.bottom,
                left: position.left,
                transform: 'translateX(-100%)',
              }}
              className="z-50 min-w-[180px] overflow-hidden rounded-md border border-pastel-300 bg-pastel-50 py-1 shadow-lg"
            >
              {activeInput ? (
                <div className="px-2 py-1">
                  <input
                    // biome-ignore lint/a11y/noAutofocus: o campo só aparece depois de um clique explícito no item do menu
                    autoFocus
                    type="text"
                    value={inputValue}
                    placeholder={activeInput.placeholder}
                    onChange={(event) => setInputValue(event.target.value)}
                    onKeyDown={handleInputKeyDown}
                    onClick={(event) => event.stopPropagation()}
                    className="w-full rounded-sm border border-pastel-300 bg-pastel-50 px-2 py-1.5 text-xs text-pastel-700 outline-none placeholder:text-pastel-400 focus:border-pastel-500"
                  />
                  <p className="mt-1 px-1 text-[10px] text-pastel-400">
                    Enter para confirmar · Esc para cancelar
                  </p>
                </div>
              ) : (
                currentItems.map((item) => (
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
                ))
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
