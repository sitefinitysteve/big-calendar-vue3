import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { differenceInDays, eachDayOfInterval, endOfMonth, isSameDay, parseISO, startOfDay, startOfMonth } from 'date-fns'
import BigCalendar from '@/calendar/components/CalendarContainer.vue'
import { useCalendarStore } from '@/stores/calendar'
import {
  calculateMonthEventPositions,
  getCalendarCells,
  getMonthCellEvents,
  groupMonthEventsByDay,
  localDayKey,
} from '@/calendar/helpers'
import type { IEvent, IUser } from '@/calendar/interfaces'

const USER: IUser = { id: 'u1', name: 'Ada', picturePath: null }

/** The pre-optimisation algorithm, kept verbatim as the reference. */
function legacyPositions(multi: IEvent[], single: IEvent[], selectedDate: Date, maxVisible = 3) {
  const monthStart = startOfMonth(selectedDate)
  const monthEnd = endOfMonth(selectedDate)
  const eventPositions: Record<string, number> = {}
  const occupied: Record<string, boolean[]> = {}
  eachDayOfInterval({ start: monthStart, end: monthEnd }).forEach(day => {
    occupied[day.toISOString()] = Array.from({ length: maxVisible }, () => false)
  })
  const sorted = [
    ...[...multi].sort((a, b) => {
      const ad = differenceInDays(parseISO(a.endDate), parseISO(a.startDate))
      const bd = differenceInDays(parseISO(b.endDate), parseISO(b.startDate))
      return bd - ad || parseISO(a.startDate).getTime() - parseISO(b.startDate).getTime()
    }),
    ...[...single].sort((a, b) => parseISO(a.startDate).getTime() - parseISO(b.startDate).getTime()),
  ]
  sorted.forEach(event => {
    const s = parseISO(event.startDate)
    const e = parseISO(event.endDate)
    const days = eachDayOfInterval({ start: s < monthStart ? monthStart : s, end: e > monthEnd ? monthEnd : e })
    let position = -1
    for (let i = 0; i < maxVisible; i++) {
      if (days.every(day => { const p = occupied[startOfDay(day).toISOString()]; return p && !p[i] })) {
        position = i
        break
      }
    }
    if (position !== -1) {
      days.forEach(day => { occupied[startOfDay(day).toISOString()]![position] = true })
      eventPositions[event.id] = position
    }
  })
  return eventPositions
}

/** Deterministic PRNG so failures reproduce. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

function randomEvents(count: number, seed: number): IEvent[] {
  const rand = rng(seed)
  return Array.from({ length: count }, (_, i) => {
    // Spread across Dec 2024 - Feb 2025 so some events straddle month edges.
    const start = new Date(2024, 11, 1 + Math.floor(rand() * 80), Math.floor(rand() * 24), Math.floor(rand() * 4) * 15)
    const kind = rand()
    const end = kind < 0.6
      ? new Date(start.getTime() + (15 + Math.floor(rand() * 180)) * 60_000)
      : kind < 0.95
        ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1 + Math.floor(rand() * 9), Math.floor(rand() * 24))
        : new Date(start.getTime() - 2 * 86_400_000) // reversed range
    return {
      id: i + 1,
      title: `E${i}`,
      description: '',
      color: 'blue',
      user: USER,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      isAllDay: rand() < 0.1,
    }
  })
}

function split(events: IEvent[]) {
  const single = events.filter(e => isSameDay(parseISO(e.startDate), parseISO(e.endDate)) && !e.isAllDay)
  const multi = events.filter(e => !isSameDay(parseISO(e.startDate), parseISO(e.endDate)) || !!e.isAllDay)
  return { single, multi }
}

describe('month helpers match the previous implementation', () => {
  const selected = new Date(2025, 0, 15)

  for (const seed of [1, 2, 3, 42]) {
    for (const maxVisible of [3, 5]) {
      it(`calculateMonthEventPositions (seed ${seed}, max ${maxVisible})`, () => {
        const { single, multi } = split(randomEvents(400, seed))
        expect(calculateMonthEventPositions([...multi], [...single], selected, maxVisible))
          .toEqual(legacyPositions(multi, single, selected, maxVisible))
      })
    }

    it(`groupMonthEventsByDay equals getMonthCellEvents per cell (seed ${seed})`, () => {
      const { single, multi } = split(randomEvents(400, seed))
      const positions = calculateMonthEventPositions([...multi], [...single], selected)
      const all = [...multi, ...single]
      const cells = getCalendarCells(selected, 1)
      const grouped = groupMonthEventsByDay(cells, all, positions)
      for (const cell of cells) {
        expect(grouped.get(localDayKey(cell.date)) ?? []).toEqual(getMonthCellEvents(cell.date, all, positions))
      }
    })
  }

  it('does not mutate the input arrays', () => {
    const { single, multi } = split(randomEvents(50, 7))
    const before = [multi.map(e => e.id), single.map(e => e.id)]
    calculateMonthEventPositions(multi, single, selected)
    expect([multi.map(e => e.id), single.map(e => e.id)]).toEqual(before)
  })
})

describe('selection reactivity', () => {
  it('changing selectedEventId does not re-render day cells', async () => {
    const store = useCalendarStore()
    const events: IEvent[] = [1, 2, 3].map(id => ({
      id,
      title: `E${id}`,
      description: '',
      color: 'blue',
      user: USER,
      startDate: new Date(2025, 0, 10 + id, 9).toISOString(),
      endDate: new Date(2025, 0, 10 + id, 10).toISOString(),
    }))
    store.initialize([USER], events)
    store.setSelectedDate(new Date(2025, 0, 15))

    const dayCellClassName = vi.fn(() => undefined)
    const w = mount(BigCalendar, {
      props: { view: 'month', selectedEventId: 1, dayCellClassName },
      attachTo: document.body,
    })
    await nextTick()
    expect(w.find('.bc-event-badge[data-event-id="1"]').attributes('data-selected')).toBe('')
    dayCellClassName.mockClear()

    await w.setProps({ selectedEventId: 2 })

    expect(dayCellClassName).not.toHaveBeenCalled()
    expect(w.find('.bc-event-badge[data-event-id="1"]').attributes('data-selected')).toBeUndefined()
    expect(w.find('.bc-event-badge[data-event-id="2"]').attributes('data-selected')).toBe('')
    w.unmount()
  })
})
