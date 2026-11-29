import { homedir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from 'drizzle-kit'

function getDefaultDatabasePath(): string {
  if (process.platform === 'darwin') {
    return join(
      homedir(),
      'Library',
      'Application Support',
      'pastelplay',
      'pastelplay.sqlite',
    )
  }

  if (process.platform === 'win32') {
    return join(
      process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'),
      'pastelplay',
      'pastelplay.sqlite',
    )
  }

  return join(
    process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'),
    'pastelplay',
    'pastelplay.sqlite',
  )
}

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/main/database/schema.ts',
  dbCredentials: {
    url: process.env.PASTELPLAY_DB_PATH ?? getDefaultDatabasePath(),
  },
})
