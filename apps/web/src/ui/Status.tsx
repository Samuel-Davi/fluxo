// Carregando ou falha de um ou mais GETs.
export function Status({ error, onRetry }: { error: string; onRetry: () => void }) {
  if (!error) return <p role="status">Carregando…</p>
  return (
    <div className="card">
      <p role="alert">{error}</p>
      <button type="button" onClick={onRetry}>
        Tentar de novo
      </button>
    </div>
  )
}
