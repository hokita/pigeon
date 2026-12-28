import { describe, it, expect } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useWideLayout, WIDE_LAYOUT_QUERY } from './useWideLayout'
import { setWide } from './testing/media'

function Probe() {
  return <p>{useWideLayout() ? 'wide' : 'narrow'}</p>
}

describe('useWideLayout', () => {
  it('asks for at least 1024px', () => {
    expect(WIDE_LAYOUT_QUERY).toBe('(min-width: 1024px)')
  })

  it('follows the media query as the window crosses 1024px', () => {
    render(<Probe />)
    expect(screen.getByText('narrow')).toBeInTheDocument()
    act(() => setWide(true))
    expect(screen.getByText('wide')).toBeInTheDocument()
    act(() => setWide(false))
    expect(screen.getByText('narrow')).toBeInTheDocument()
  })
})
