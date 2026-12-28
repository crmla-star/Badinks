import { MAX_COURTS, PLAYERS_PER_GAME, type Court } from '../lib/queue'
import type { RotationMode } from '../lib/types'
import { Button, Card } from './ui'

interface Props {
  closed: boolean
  courts: Court[]
  waitingCount: number
  paused: boolean
  rotationMode: RotationMode
  onSetRotation: (mode: RotationMode) => void
  pending: string | null
  /** null = every free court */
  onStart: (court: number | null) => void
  onEnd: (court: Court) => void
  onSetCourts: (count: number) => void
  onTogglePause: () => void
  onCopyOrganizerLink: () => void
  onReset: () => void
  onClose: () => void
}

export function OrganizerPanel(p: Props) {
  const busy = p.pending !== null
  const { closed, courts } = p
  const playing = courts.some((c) => c.round)
  const canStart = !p.paused && p.waitingCount >= PLAYERS_PER_GAME
  const free = courts.filter((c) => !c.round).length
  const startable = canStart ? Math.min(free, Math.floor(p.waitingCount / PLAYERS_PER_GAME)) : 0
  const last = courts[courts.length - 1]

  return (
    <Card className="ring-2! ring-court-700/15!">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-xs font-bold tracking-[0.14em] text-court-700 uppercase">
          <KeyIcon /> Organizer
        </h2>
        <span className="text-xs font-medium text-court-700/70">Only you see this</span>
      </div>

      {!closed && (
        <>
          {startable > 1 && (
            <Button size="lg" block className="mb-3" onClick={() => p.onStart(null)} loading={p.pending === 'start-all'} disabled={busy}>
              Start {startable} games
            </Button>
          )}
          <ul className="space-y-2" aria-label="Courts">
            {courts.map((c) => (
              <li key={c.number} className="flex items-center justify-between gap-3 rounded-2xl bg-court-50 py-2 pr-2 pl-4">
                <span className="min-w-0">
                  <span className="block font-bold">Court {c.number}</span>
                  <span className="block text-sm text-court-800/75">{c.round ? `Game ${c.round.round_number}` : 'Free'}</span>
                </span>
                {c.round ? (
                  <Button
                    variant="court"
                    aria-label={`End game on court ${c.number}`}
                    onClick={() => p.onEnd(c)}
                    loading={p.pending === `end-${c.number}`}
                    disabled={busy}
                  >
                    End game
                  </Button>
                ) : (
                  <Button
                    aria-label={`Start game on court ${c.number}`}
                    onClick={() => p.onStart(c.number)}
                    loading={p.pending === `start-${c.number}`}
                    disabled={busy || !canStart}
                  >
                    Start game
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => p.onSetCourts(courts.length - 1)}
              disabled={busy || courts.length <= 1 || Boolean(last?.round)}
            >
              − Remove court
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => p.onSetCourts(courts.length + 1)}
              disabled={busy || courts.length >= MAX_COURTS}
            >
              + Add court
            </Button>
          </div>
          <p className="mt-2 min-h-5 text-center text-sm text-court-800/75">
            {p.paused
              ? playing ? 'Queue paused: next games won’t start automatically.' : 'Resume the queue to start a game.'
              : free > 0 && !canStart
                ? `Need ${PLAYERS_PER_GAME - p.waitingCount} more waiting to start a free court.`
                : playing && (p.rotationMode === 'fair_random'
                  ? 'Ending a game puts the next 4 on that court: fewest games played first, with new teams.'
                  : 'Ending a game moves its 4 players to the back and puts the next 4 on that court.')}
            {courts.length > 1 && last?.round && ` To remove court ${last.number}, end its game while the queue is paused.`}
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={p.onTogglePause} loading={p.pending === 'pause'} disabled={busy}>
              {p.paused ? 'Resume queue' : 'Pause queue'}
            </Button>
            <Button variant="outline" onClick={p.onCopyOrganizerLink}>
              Organizer link
            </Button>
          </div>
        </>
      )}

      <details className="group mt-4 rounded-2xl bg-court-50 px-4 py-1">
        <summary className="flex h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold text-court-800">
          Session settings
          <span className="transition-transform group-open:rotate-180" aria-hidden="true">▾</span>
        </summary>
        <div className="grid gap-2 pt-1 pb-4">
          {!closed && (
            <fieldset className="mb-2">
              <legend className="mb-2 text-sm font-semibold text-court-900">Rotation</legend>
              <div className="grid gap-2">
                {([
                  ['fair_random', 'Mix it up', 'Fewest games played goes next, ties at random. Teams change every game.'],
                  ['fifo', 'Classic 4 off, 4 on', 'The 4 who played go to the back, in order. Best for bigger groups.'],
                ] as const).map(([mode, title, desc]) => {
                  const on = p.rotationMode === mode
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={on}
                      disabled={busy || on}
                      onClick={() => p.onSetRotation(mode)}
                      className={`rounded-xl p-3 text-left ring-1 ring-inset transition-colors ${
                        on ? 'bg-court-700 text-white ring-court-700' : 'bg-white text-court-900 ring-court-200 hover:bg-court-50'
                      } disabled:cursor-default`}
                    >
                      <span className="block font-semibold">{on ? '● ' : '○ '}{title}</span>
                      <span className={`block text-xs ${on ? 'text-court-100' : 'text-court-800/75'}`}>{desc}</span>
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-xs text-court-800/70">Changes apply when the next game ends.</p>
            </fieldset>
          )}
          <Button variant="danger" size="sm" onClick={p.onReset} disabled={busy}>
            {closed ? 'Reopen with empty queue' : 'Reset session (clear all players)'}
          </Button>
          {!closed && (
            <Button variant="danger" size="sm" onClick={p.onClose} disabled={busy}>
              Close session
            </Button>
          )}
          <p className="text-xs text-court-800/70">
            Tip: tap ↓ next to a player to move them back one spot, ✕ to remove them.
          </p>
        </div>
      </details>
    </Card>
  )
}

const KeyIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
    <circle cx="8" cy="15" r="4" />
    <path d="M11 12l9-9M17 6l3 3" />
  </svg>
)
