import type { Context } from 'hono'
import type { z } from 'zod'
import { invalidRequest } from './errors'

export async function parseJson<T extends z.ZodType>(
  c: Context,
  schema: T,
): Promise<z.infer<T>> {
  let body: unknown

  try {
    body = await c.req.json()
  } catch {
    throw invalidRequest('O corpo da requisição precisa ser um JSON válido.')
  }

  const result = schema.safeParse(body)

  if (!result.success) {
    const issue = result.error.issues[0]
    const path = issue?.path.join('.') || 'corpo'
    throw invalidRequest(`${path}: ${issue?.message ?? 'valor inválido'}`)
  }

  return result.data
}
