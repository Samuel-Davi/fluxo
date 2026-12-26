export function Unavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="app">
      <div className="card screen-in">
        <p role="alert">Não foi possível conectar ao servidor. Tente de novo.</p>
        <button type="button" onClick={onRetry}>
          Tentar de novo
        </button>
      </div>
    </main>
  )
}
