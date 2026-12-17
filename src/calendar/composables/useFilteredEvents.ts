import { computed, type Ref } from 'vue'
import { parseISO, isSameDay, startOfWeek, endOfWeek } from 'date-fns'
import { useCalendarStore } from '@/stores/calendar'
import type { IEvent } from '@/calendar/interfaces'
import type { TCalendarView, TWeekStartsOn } from '@/calendar/types'

/** Inclusive [start, end] of the range `view` shows around `selectedDate`. */
function viewRange(view: TCalendarView, selectedDate: Date, weekStartsOn: TWeekStartsOn): [number, number] | null {
  const y = selectedDate.getFullYear()
  const m = selectedDate.getMonth()
  const d = selectedDate.getDate()

  switch (view) {
    case 'year':
      return [new Date(y, 0, 1).getTime(), new Date(y, 11, 31, 23, 59, 59, 999).getTime()]
    case 'month':
    case 'agenda':
      return [new Date(y, m, 1).getTime(), new Date(y, m + 1, 0, 23, 59, 59, 999).getTime()]
    case 'week':
      return [
        startOfWeek(selectedDate, { weekStartsOn }).getTime(),
        endOfWeek(selectedDate, { weekStartsOn }).getTime(),
      ]
    case 'day':
      return [new Date(y, m, d, 0, 0, 0).getTime(), new Date(y, m, d, 23, 59, 59).getTime()]
    default:
      return null
  }
}

export function useFilteredEvents(view: Ref<TCalendarView>, weekStartsOn?: Ref<TWeekStartsOn>) {
  const store = useCalendarStore()

  // One pass: parse each event once, then range-check and split it.
  const partitioned = computed(() => {
    const filtered: IEvent[] = []
    const single: IEvent[] = []
    const multi: IEvent[] = []

    const range = viewRange(view.value, store.selectedDate, weekStartsOn?.value ?? 0)
    if (!range) return { filtered, single, multi }
    const [rangeStart, rangeEnd] = range
    const selectedUserId = store.selectedUserId
    const allUsers = selectedUserId === 'all'

    for (const event of store.events) {
      if (!allUsers && event.user.id !== selectedUserId) continue

      const start = parseISO(event.startDate)
      const end = parseISO(event.endDate)
      // NaN fails both comparisons, as the old Date comparisons did.
      if (!(start.getTime() <= rangeEnd && end.getTime() >= rangeStart)) continue

      filtered.push(event)
      if (isSameDay(start, end) && !event.isAllDay) single.push(event)
      else multi.push(event)
    }

    return { filtered, single, multi }
  })

  const filteredEvents = computed(() => partitioned.value.filtered)
  const singleDayEvents = computed(() => partitioned.value.single)
  const multiDayEvents = computed(() => partitioned.value.multi)

  // For year view: only use start dates as indicators. Other views never read
  // it, so skip the copies there.
  const eventStartDates = computed<IEvent[]>(() =>
    view.value === 'year'
      ? filteredEvents.value.map(event => ({ ...event, endDate: event.startDate }))
      : [],
  )

  return { filteredEvents, singleDayEvents, multiDayEvents, eventStartDates }
}
