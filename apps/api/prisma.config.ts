import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // No Prisma 7 o seed só roda com `prisma db seed` (migrate dev não roda mais sozinho).
    seed: 'tsx --env-file-if-exists=.env prisma/seed.ts',
  },
  datasource: {
    url: process.env['DATABASE_URL'] ?? '',
  },
})
