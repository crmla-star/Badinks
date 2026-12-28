import type { Player, Round, SessionState } from './types'

export const PLAYERS_PER_GAME = 4
export const MAX_COURTS = 8 // also enforced by the database

export interface QueuedPlayer extends Player {
  /** 1-based position among waiting players (null while on court) */
  position: number | null
}

export interface QueueView {
  playing: QueuedPlayer[]
  upNext: QueuedPlayer[]
  waiting: QueuedPlayer[]
  total: number
}

/**
 * Splits the players into NOW PLAYING / UP NEXT / WAITING, in FIFO order.
 * UP NEXT is one group of 4, or one group per free court if several are free.
 */
export function splitQueue(players: Player[], freeCourts = 0): QueueView {
  const sorted = [...players].sort((a, b) => a.queue_pos - b.queue_pos)
  const playing = sorted
    .filter((p) => p.state === 'playing')
    .sort((a, b) => (a.court_number ?? 0) - (b.court_number ?? 0) || (a.court_slot ?? 9) - (b.court_slot ?? 9))
    .map((p) => ({ ...p, position: null }))
  const inLine = sorted
    .filter((p) => p.state === 'waiting')
    .map((p, i) => ({ ...p, position: i + 1 }))
  const nextCount = PLAYERS_PER_GAME * Math.max(1, freeCourts)
  return {
    playing,
    upNext: inLine.slice(0, nextCount),
    waiting: inLine.slice(nextCount),
    total: players.length,
  }
}

/** Why a court has no game on it. */
export type IdlePhase =
  | { kind: 'closed' }
  | { kind: 'paused' }
  | { kind: 'ready' }
  | { kind: 'needPlayers'; missing: number }

export type GamePhase = { kind: 'playing'; rounds: number[] } | IdlePhase

export interface Court {
  number: number
  /** the running game, or null if the court is free */
  round: Round | null
  players: QueuedPlayer[]
  /** set when the court is free */
  idle: IdlePhase | null
}

export function freeCourtCount({ session, current_rounds }: SessionState) {
  return Math.max(0, session.court_count - current_rounds.length)
}

/** `groupsAhead`: free courts that get their 4 players before this one. */
function idlePhase({ session, players }: SessionState, groupsAhead = 0): IdlePhase {
  if (session.status === 'closed') return { kind: 'closed' }
  if (session.is_paused) return { kind: 'paused' }
  const waiting = players.filter((p) => p.state === 'waiting').length
  const missing = PLAYERS_PER_GAME * (groupsAhead + 1) - waiting
  return missing <= 0 ? { kind: 'ready' } : { kind: 'needPlayers', missing }
}

/** Every court in use, in order, with its game or the reason it's free. */
export function listCourts(state: SessionState, view: QueueView): Court[] {
  let free = 0
  return Array.from({ length: state.session.court_count }, (_, i) => {
    const number = i + 1
    const round = state.current_rounds.find((r) => r.court_number === number) ?? null
    return {
      number,
      round,
      players: view.playing.filter((p) => p.court_number === number),
      idle: round ? null : idlePhase(state, free++),
    }
  })
}

/** One status for the whole session, used for the badge. */
export function gamePhase(state: SessionState): GamePhase {
  if (state.session.status !== 'closed' && state.current_rounds.length > 0) {
    return { kind: 'playing', rounds: state.current_rounds.map((r) => r.round_number) }
  }
  return idlePhase(state)
}

/** Splits a round's names (stored team 1 first, then team 2) into two teams. */
export function teamsOf(names: string[]): [string[], string[]] | null {
  return names.length === 4 ? [names.slice(0, 2), names.slice(2, 4)] : null
}

/** "Ava & Ben vs Cy & Dee" */
export function formatMatchup(names: string[]) {
  const t = teamsOf(names)
  return t ? `${t[0].join(' & ')} vs ${t[1].join(' & ')}` : names.join(', ')
}

/** What a specific player should see about themselves. */
export function describeMe(view: QueueView, playerId: string | null, courtCount: number, freeCourts: number) {
  if (!playerId) return null
  const onCourt = view.playing.find((p) => p.id === playerId)
  if (onCourt) {
    const where = courtCount > 1 && onCourt.court_number ? `Court ${onCourt.court_number}` : 'court'
    return { player: onCourt, text: `You're on ${where}!`, tone: 'playing' as const }
  }
  const inLine = [...view.upNext, ...view.waiting].find((p) => p.id === playerId)
  if (!inLine || inLine.position === null) return null
  // groups of 4 take the free courts first, then one group goes on per finished game
  const group = Math.ceil(inLine.position / PLAYERS_PER_GAME)
  if (group <= Math.max(1, freeCourts)) {
    return {
      player: inLine,
      text: freeCourts > 0 ? "You're in the next group to start" : "You're up next — get ready!",
      tone: 'next' as const,
    }
  }
  const gamesAway = group - freeCourts
  return {
    player: inLine,
    text: `About ${gamesAway} game${gamesAway === 1 ? '' : 's'} to wait`,
    tone: 'waiting' as const,
  }
}
