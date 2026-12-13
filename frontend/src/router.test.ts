import { describe, it, expect } from 'vitest'
import { parseRoute, routePath, type Route } from './router'

describe('parseRoute', () => {
  it.each<[string, string, Route]>([
    ['/', '', { page: 'feed' }],
    ['/', '?type=price-watch', { page: 'feed', type: 'price-watch' }],
    ['/', '?type=Bad%20Type', { page: 'feed' }],
    ['/', '?unread=1', { page: 'feed', unread: true }],
    ['/', '?type=news&unread=1', { page: 'feed', type: 'news', unread: true }],
    ['/', '?unread=yes', { page: 'feed' }],
    ['/', '?type=Bad%20Type&unread=1', { page: 'feed', unread: true }],
    ['/items/i_0123456789abcdef0123', '', { page: 'item', id: 'i_0123456789abcdef0123' }],
    ['/items/bad', '', { page: 'feed' }],
    ['/nope', '', { page: 'feed' }],
    ['/trash', '', { page: 'trash' }],
    ['/trash/x', '', { page: 'feed' }],
    [
      '/',
      '?q=%E5%80%A4%E4%B8%8B%E3%81%92&type=news&unread=1',
      { page: 'feed', type: 'news', unread: true, q: '値下げ' },
    ],
    ['/', '?q=+Lumen+7+', { page: 'feed', q: 'Lumen 7' }],
    ['/', '?q=%20%20', { page: 'feed' }],
    ['/', `?q=${'x'.repeat(101)}`, { page: 'feed' }],
    ['/', '?q=a+b+c+d+e+f', { page: 'feed' }],
    ['/', '?q=a+b+c+d+e', { page: 'feed', q: 'a b c d e' }],
    ['/', `?q=${'x'.repeat(100)}`, { page: 'feed', q: 'x'.repeat(100) }],
  ])('%s%s', (path, search, route) => {
    expect(parseRoute(path, search)).toEqual(route)
  })

  it.each<Route>([
    { page: 'feed' },
    { page: 'feed', type: 'news' },
    { page: 'feed', unread: true },
    { page: 'feed', type: 'news', unread: true },
    { page: 'feed', type: 'news', unread: true, q: 'a b' },
    { page: 'feed', q: '値下げ & more' },
    { page: 'item', id: 'i_0123456789abcdef0123' },
    { page: 'trash' },
  ])('routePath round-trips %j', (route) => {
    const url = new URL(routePath(route), 'http://x')
    expect(parseRoute(url.pathname, url.search)).toEqual(route)
  })

  it('routePath writes the type before unread', () => {
    expect(routePath({ page: 'feed', type: 'news', unread: true })).toBe('/?type=news&unread=1')
  })

  it('routePath writes q last', () => {
    expect(routePath({ page: 'feed', type: 'news', unread: true, q: 'a b' })).toBe(
      '/?type=news&unread=1&q=a+b'
    )
  })
})
