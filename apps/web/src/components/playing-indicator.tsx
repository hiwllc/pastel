import { cn } from '../utils'

// Barrinhas de equalizador (mesmo desenho do desktop); cor vem do text-* do pai
export function PlayingIndicator({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn('flex h-3 items-end gap-0.5', className)}>
      <span className="h-full w-0.5 origin-bottom animate-[eq-bounce_0.9s_ease-in-out_infinite] bg-current" />
      <span className="h-full w-0.5 origin-bottom animate-[eq-bounce_0.9s_ease-in-out_infinite] bg-current [animation-delay:150ms]" />
      <span className="h-full w-0.5 origin-bottom animate-[eq-bounce_0.9s_ease-in-out_infinite] bg-current [animation-delay:300ms]" />
    </span>
  )
}
