import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// Telas carregadas sob demanda (lazy) demoram mais com o cache frio.
configure({ asyncUtilTimeout: 3000 })
afterEach(cleanup)
