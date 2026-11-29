import { cn } from '../../../shared/utils'

type Props = {
  className?: string
}

export function PlayingIndicator({ className }: Props) {
  return (
    <div
      className={cn('flex h-3 items-end gap-[2px]', className)}
      aria-hidden="true"
    >
      <span className="h-full w-0.5 origin-bottom animate-[eq-bounce_0.9s_ease-in-out_infinite] bg-current" />
      <span className="h-full w-0.5 origin-bottom animate-[eq-bounce_0.9s_ease-in-out_infinite] bg-current [animation-delay:150ms]" />
      <span className="h-full w-0.5 origin-bottom animate-[eq-bounce_0.9s_ease-in-out_infinite] bg-current [animation-delay:300ms]" />
    </div>
  )
}
