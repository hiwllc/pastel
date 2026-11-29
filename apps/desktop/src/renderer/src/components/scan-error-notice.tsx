import { cn } from '../../../shared/utils'

type Props = {
  error: string
  failedPaths: Array<string>
  className?: string
}

export function ScanErrorNotice({ error, failedPaths, className }: Props) {
  return (
    <div
      className={cn(
        'rounded-lg bg-accent-pink/20 px-4 py-3 text-xs text-pastel-700',
        className,
      )}
    >
      <p>{error}</p>

      {failedPaths.length > 0 ? (
        <details className="mt-2">
          <summary className="cursor-pointer select-none text-pastel-700/80">
            Ver detalhes
          </summary>
          <ul className="mt-2 space-y-1">
            {failedPaths.map((path) => (
              <li
                key={path}
                className="truncate text-pastel-700/70"
                title={path}
              >
                {path}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}
