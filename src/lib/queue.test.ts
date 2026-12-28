import { describe, expect, it } from 'vitest'
import { describeMe, formatMatchup, freeCourtCount, gamePhase, listCourts, splitQueue } from './queue'
import type { Player, SessionState } from './types'

const mk = (name: string, pos: number, state: Player['state'] = 'waiting', slot: number | null = null, court = 1): Player => ({
  id: name, name, state, queue_pos: pos, joined_at: '', games_played: 0, court_slot: slot,
  court_number: state === 'playing' ? court : null,
})

const session = (over: Partial<SessionState['session']> = {}): SessionState['session'] => ({
  id: 's', code: 'ABCDEF', name: 'Test', status: 'open', is_paused: false,
  round_count: 0, rotation_mode: 'fair_random', court_count: 2, version: 1, created_at: '', ...over,
})

describe('splitQueue', () => {
  it('orders by queue position and splits playing / up next / waiting', () => {
    const players = [
      mk('I', 9), mk('A', 1, 'playing'), mk('E', 5), mk('B', 2, 'playing'),
      mk('C', 3, 'playing'), mk('D', 4, 'playing'), mk('F', 6), mk('G', 7), mk('H', 8),
    ]
    const v = splitQueue(players)
    expect(v.playing.map((p) => p.name)).toEqual(['A', 'B', 'C', 'D'])
    expect(v.upNext.map((p) => p.name)).toEqual(['E', 'F', 'G', 'H'])
    expect(v.waiting.map((p) => [p.name, p.position])).toEqual([['I', 5]])
    expect(v.upNext[0].position).toBe(1)
    expect(v.total).toBe(9)
  })

  it('handles rotated positions (finished players at the back)', () => {
    // after round 1: A-D moved behind I
    const v = splitQueue([
      mk('E', 5, 'playing'), mk('F', 6, 'playing'), mk('G', 7, 'playing'), mk('H', 8, 'playing'),
      mk('I', 9), mk('A', 10), mk('B', 11), mk('C', 12), mk('D', 13),
    ])
    expect(v.upNext.map((p) => p.name)).toEqual(['I', 'A', 'B', 'C'])
    expect(v.waiting.map((p) => p.name)).toEqual(['D'])
  })

  it('orders players on court by team seat', () => {
    const v = splitQueue([
      mk('A', 1, 'playing', 3), mk('B', 2, 'playing', 1), mk('C', 3, 'playing', 4), mk('D', 4, 'playing', 2),
    ])
    expect(v.playing.map((p) => p.name)).toEqual(['B', 'D', 'A', 'C'])
  })

  it('handles an empty queue', () => {
    expect(splitQueue([])).toEqual({ playing: [], upNext: [], waiting: [], total: 0 })
  })
})

describe('gamePhase', () => {
  it('needs players when fewer than four are waiting', () => {
    expect(gamePhase({ session: session(), players: [mk('A', 1)], current_rounds: [], recent_rounds: [] }))
      .toEqual({ kind: 'needPlayers', missing: 3 })
  })
  it('is ready with four waiting', () => {
    const players = ['A', 'B', 'C', 'D'].map((n, i) => mk(n, i + 1))
    expect(gamePhase({ session: session(), players, current_rounds: [], recent_rounds: [] }).kind).toBe('ready')
  })
  it('reports paused, playing and closed', () => {
    const base = { players: [], current_rounds: [], recent_rounds: [] }
    expect(gamePhase({ ...base, session: session({ is_paused: true }) }).kind).toBe('paused')
    expect(gamePhase({ ...base, session: session({ status: 'closed' }) }).kind).toBe('closed')
    expect(gamePhase({
      ...base, session: session(), players: [mk('A', 1, 'playing')],
      current_rounds: [{ round_number: 3, court_number: 1, player_names: ['A'], started_at: '' }],
    })).toEqual({ kind: 'playing', rounds: [3] })
  })
})

describe('describeMe', () => {
  const v = splitQueue([
    mk('A', 1, 'playing'), mk('B', 2, 'playing'), mk('C', 3, 'playing'), mk('D', 4, 'playing'),
    ...'EFGHIJKLM'.split('').map((n, i) => mk(n, i + 5)),
  ])
  it('knows when you are playing, next, or waiting', () => {
    expect(describeMe(v, 'A', 1, 0)?.tone).toBe('playing')
    expect(describeMe(v, 'E', 1, 0)?.tone).toBe('next')
    expect(describeMe(v, 'I', 1, 0)?.text).toBe('About 2 games to wait')
    expect(describeMe(v, 'M', 1, 0)?.text).toBe('About 3 games to wait')
    expect(describeMe(v, 'nobody', 1, 0)).toBeNull()
    expect(describeMe(v, null, 1, 0)).toBeNull()
  })
})

describe('several courts', () => {
  const round = (round_number: number, court_number: number) =>
    ({ round_number, court_number, player_names: [], started_at: '' })
  const line = (n: number) => Array.from({ length: n }, (_, i) => mk(`w${i + 1}`, i + 10))
  const mkState = (over: Partial<SessionState>): SessionState =>
    ({ session: session(), players: [], current_rounds: [], recent_rounds: [], ...over })

  it('puts players on their own court', () => {
    const s = mkState({
      players: [mk('E', 1, 'playing', 1, 2), mk('B', 2, 'playing', 2, 1), mk('A', 3, 'playing', 1, 1), ...line(1)],
      current_rounds: [round(1, 1), round(2, 2)],
    })
    const courts = listCourts(s, splitQueue(s.players, freeCourtCount(s)))
    expect(courts.map((c) => [c.number, c.round?.round_number, c.players.map((p) => p.name)]))
      .toEqual([[1, 1, ['A', 'B']], [2, 2, ['E']]])
    expect(gamePhase(s)).toEqual({ kind: 'playing', rounds: [1, 2] })
  })

  it('gives waiting players to free courts in order', () => {
    const s = mkState({ players: line(6) })
    const view = splitQueue(s.players, freeCourtCount(s))
    expect(view.upNext).toHaveLength(6)
    expect(listCourts(s, view).map((c) => c.idle)).toEqual([{ kind: 'ready' }, { kind: 'needPlayers', missing: 2 }])
  })

  it('tells players their court and how long to wait', () => {
    const playing = mk('A', 1, 'playing', 1, 2)
    const twoFree = splitQueue(line(9), 2)
    expect(describeMe(twoFree, 'w8', 2, 2)?.tone).toBe('next')
    expect(describeMe(twoFree, 'w9', 2, 2)?.text).toBe('About 1 game to wait')
    expect(describeMe(splitQueue([playing]), 'A', 2, 1)?.text).toBe("You're on Court 2!")
  })
})

describe('normalizeSupabaseUrl', async () => {
  const { normalizeSupabaseUrl } = await import('./supabase')
  it('accepts common paste variants', () => {
    for (const v of [
      'https://abc.supabase.co', 'abc.supabase.co', '  https://abc.supabase.co/ ', '"https://abc.supabase.co"',
      'https://abc.supabase.co/rest/v1/',
    ]) expect(normalizeSupabaseUrl(v)).toBe('https://abc.supabase.co')
  })
  it('rejects garbage', () => {
    expect(normalizeSupabaseUrl('')).toBeNull()
    expect(normalizeSupabaseUrl(undefined)).toBeNull()
    expect(normalizeSupabaseUrl('eyJhbGciOi')).toBeNull()
    expect(normalizeSupabaseUrl('not a url')).toBeNull()
  })
})

describe('formatMatchup', () => {
  it('shows two teams', () => {
    expect(formatMatchup(['Ava', 'Ben', 'Cy', 'Dee'])).toBe('Ava & Ben vs Cy & Dee')
    expect(formatMatchup(['Ava', 'Ben', 'Cy'])).toBe('Ava, Ben, Cy')
  })
})
