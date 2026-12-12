// Regra de negócio violada. Sem status HTTP: o domínio não sabe de HTTP (o error-handler responde 400).
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'DomainError'
  }
}
