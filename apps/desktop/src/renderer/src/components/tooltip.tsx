import {
  type FocusEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../../shared/utils'

type Placement = 'top' | 'right'

type Props = {
  label: string
  placement?: Placement
  disabled?: boolean
  className?: string
  children: ReactNode
}

type Position = {
  top: number
  left: number
}

const SHOW_DELAY_MS = 5000

function computePosition(rect: DOMRect, placement: Placement): Position {
  if (placement === 'right') {
    return { top: rect.top + rect.height / 2, left: rect.right + 8 }
  }

  return { top: rect.top - 8, left: rect.left + rect.width / 2 }
}

export function Tooltip({
  label,
  placement = 'top',
  disabled = false,
  className,
  children,
}: Props) {
  const [position, setPosition] = useState<Position | null>(null)
  const wrapperRef = useRef<HTMLSpanElement>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )

  const show = () => {
    if (disabled) {
      return
    }

    // mouseenter e focus chegam juntos num clique: sem cancelar o anterior, o
    // primeiro temporizador ficava órfão (o hide só cancelava o último) e
    // abria um tooltip que nunca mais fechava
    clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => {
      const rect = wrapperRef.current?.getBoundingClientRect()

      if (rect) {
        setPosition(computePosition(rect, placement))
      }
    }, SHOW_DELAY_MS)
  }

  const hide = () => {
    clearTimeout(timeoutRef.current)
    setPosition(null)
  }

  // Foco só mostra o tooltip quando vem do teclado (Tab); o foco de um clique
  // não, senão ele ficaria aberto enquanto o item continuasse focado
  const showOnKeyboardFocus = (event: FocusEvent<HTMLSpanElement>) => {
    if ((event.target as HTMLElement).matches(':focus-visible')) {
      show()
    }
  }

  useEffect(() => () => clearTimeout(timeoutRef.current), [])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only detects hover/focus to position a tooltip — the actual interactive element is whatever's passed as children
    <span
      ref={wrapperRef}
      className={cn('inline-flex', className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      onPointerDown={hide}
      onFocus={showOnKeyboardFocus}
      onBlur={hide}
    >
      {children}

      {position
        ? createPortal(
            <div
              role="tooltip"
              style={{
                position: 'fixed',
                top: position.top,
                left: position.left,
                transform:
                  placement === 'right'
                    ? 'translateY(-50%)'
                    : 'translate(-50%, -100%)',
              }}
              className="pointer-events-none z-50 whitespace-nowrap rounded-md bg-pastel-900 px-2 py-1 text-xs text-pastel-50 shadow-lg"
            >
              {label}
            </div>,
            document.body,
          )
        : null}
    </span>
  )
}
