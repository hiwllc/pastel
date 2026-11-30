import { useSession } from '../session-context'

// Provisório: a biblioteca entra no próximo passo
export function HomePage() {
  const { session, signOut } = useSession()

  return (
    <main className="mx-auto max-w-sm space-y-4 px-6 py-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="text-2xl font-semibold">Pastel</h1>
      <p className="text-sm text-pastel-700">
        Conectado como “{session?.deviceName}”.
      </p>
      <button
        type="button"
        onClick={signOut}
        className="rounded-xl bg-pastel-200 px-4 py-2 text-sm text-pastel-700"
      >
        Sair
      </button>
    </main>
  )
}
