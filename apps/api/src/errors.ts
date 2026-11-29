import type { ApiError, ApiErrorCode } from '@pastel/shared'
import { HTTPException } from 'hono/http-exception'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

export class ApiFailure extends HTTPException {
  readonly code: ApiErrorCode

  constructor(
    status: ContentfulStatusCode,
    code: ApiErrorCode,
    message: string,
  ) {
    super(status, { message })
    this.code = code
  }
}

export const unauthorized = () =>
  new ApiFailure(401, 'unauthorized', 'Token ausente, inválido ou revogado.')

export const notFound = (what: string) =>
  new ApiFailure(404, 'not_found', `${what} não encontrado(a).`)

export const invalidRequest = (message: string) =>
  new ApiFailure(400, 'invalid_request', message)

export function toErrorBody(code: ApiErrorCode, message: string): ApiError {
  return { error: { code, message } }
}
