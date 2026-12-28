import '@testing-library/jest-dom'
import { beforeEach } from 'vitest'
import { installMatchMedia } from './testing/media'

beforeEach(installMatchMedia)
