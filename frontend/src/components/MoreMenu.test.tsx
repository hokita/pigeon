import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MoreMenu } from './MoreMenu'

const trash = vi.fn()
const signOut = vi.fn()

function renderMenu() {
  render(
    <>
      <MoreMenu
        items={[
          { label: 'Move to Trash', onSelect: trash },
          { label: 'Sign out', onSelect: signOut },
        ]}
      />
      <p>outside</p>
    </>
  )
  return screen.getByRole('button', { name: 'More' })
}

describe('MoreMenu', () => {
  it('starts closed and says it opens a menu', () => {
    const more = renderMenu()
    expect(more).toHaveAttribute('aria-haspopup', 'menu')
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('opens on click with focus on the first item', () => {
    const more = renderMenu()
    fireEvent.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')
    const items = screen.getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['Move to Trash', 'Sign out'])
    expect(items[0]).toHaveFocus()
  })

  it('arrow keys move between items and wrap around', () => {
    fireEvent.click(renderMenu())
    const [first, second] = screen.getAllByRole('menuitem')
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(second).toHaveFocus()
    fireEvent.keyDown(second, { key: 'ArrowDown' })
    expect(first).toHaveFocus()
    fireEvent.keyDown(first, { key: 'ArrowUp' })
    expect(second).toHaveFocus()
  })

  it('Escape closes it and puts focus back on More', () => {
    const more = renderMenu()
    fireEvent.click(more)
    fireEvent.keyDown(screen.getAllByRole('menuitem')[0], { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(more).toHaveFocus()
  })

  it('a press outside closes it', () => {
    fireEvent.click(renderMenu())
    fireEvent.pointerDown(screen.getByText('outside'))
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('choosing an item closes the menu, returns focus to More and runs the action', () => {
    const more = renderMenu()
    fireEvent.click(more)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    expect(signOut).toHaveBeenCalledTimes(1)
    expect(trash).not.toHaveBeenCalled()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(more).toHaveFocus()
  })
})
