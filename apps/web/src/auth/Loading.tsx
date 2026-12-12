// A API gratuita dorme quando fica parada; sem este aviso a tela parece travada.
export function Loading() {
  return (
    <main className="app">
      <p role="status">Carregando… o servidor pode levar até um minuto para acordar.</p>
    </main>
  )
}
