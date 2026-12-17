import {
  addDays,
  addMonths,
  addWeeks,
  subDays,
  subMonths,
  subWeeks,
  isSameWeek,
  isSameDay,
  isSameMonth,
  startOfWeek,
  startOfMonth,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  differenceInMinutes,
  startOfDay,
  differenceInDays,
  endOfYear,
  startOfYear,
  subYears,
  addYears,
  isSameYear,
  isWithinInterval,
} from 'date-fns'

import type { Locale } from 'date-fns'
import { datePattern } from '@/calendar/date-format'
import type { ICalendarCell, IEvent } from '@/calendar/interfaces'
import type { TCalendarView, TVisibleHours, TWeekStartsOn, TWorkingHours } from '@/calendar/types'

// ================ Header helper functions ================ //

export function rangeText(view: TCalendarView, date: Date, locale?: Locale, weekStartsOn: TWeekStartsOn = 0) {
  const formatString = datePattern(locale)
  const opts = locale ? { locale } : undefined
  let start: Date
  let end: Date

  switch (view) {
    case 'agenda':
      start = startOfMonth(date)
      end = endOfMonth(date)
      break
    case 'year':
      start = startOfYear(date)
      end = endOfYear(date)
      break
    case 'month':
      start = startOfMonth(date)
      end = endOfMonth(date)
      break
    case 'week':
      start = startOfWeek(date, { weekStartsOn })
      end = endOfWeek(date, { weekStartsOn })
      break
    case 'day':
      return format(date, formatString, opts)
    default:
      return 'Error while formatting '
  }

  return `${format(start, formatString, opts)} - ${format(end, formatString, opts)}`
}

export function navigateDate(date: Date, view: TCalendarView, direction: 'previous' | 'next'): Date {
  const operations = {
    agenda: direction === 'next' ? addMonths : subMonths,
    year: direction === 'next' ? addYears : subYears,
    month: direction === 'next' ? addMonths : subMonths,
    week: direction === 'next' ? addWeeks : subWeeks,
    day: direction === 'next' ? addDays : subDays,
  }

  return operations[view](date, 1)
}

export function getEventsCount(events: IEvent[], date: Date, view: TCalendarView, weekStartsOn: TWeekStartsOn = 0): number {
  const compareFns = {
    agenda: isSameMonth,
    year: isSameYear,
    day: isSameDay,
    week: (a: Date, b: Date) => isSameWeek(a, b, { weekStartsOn }),
    month: isSameMonth,
  }

  return events.filter(event => compareFns[view](new Date(event.startDate), date)).length
}

// ================ Week and day view helper functions ================ //

export function getCurrentEvents(events: IEvent[]) {
  const now = new Date()
  return events.filter(event => isWithinInterval(now, { start: parseISO(event.startDate), end: parseISO(event.endDate) })) || null
}

export function groupEvents(dayEvents: IEvent[]) {
  const sortedEvents = dayEvents.sort((a, b) => parseISO(a.startDate).getTime() - parseISO(b.startDate).getTime())
  const groups: IEvent[][] = []

  for (const event of sortedEvents) {
    const eventStart = parseISO(event.startDate)

    let placed = false
    for (const group of groups) {
      const lastEventInGroup = group[group.length - 1]!
      const lastEventEnd = parseISO(lastEventInGroup.endDate)

      if (eventStart >= lastEventEnd) {
        group.push(event)
        placed = true
        break
      }
    }

    if (!placed) groups.push([event])
  }

  return groups
}

export function getEventBlockStyle(event: IEvent, day: Date, groupIndex: number, groupSize: number, visibleHoursRange?: { from: number; to: number }) {
  const startDate = parseISO(event.startDate)
  const dayStart = new Date(day.setHours(0, 0, 0, 0))
  const eventStart = startDate < dayStart ? dayStart : startDate
  const startMinutes = differenceInMinutes(eventStart, dayStart)

  let top

  if (visibleHoursRange) {
    const visibleStartMinutes = visibleHoursRange.from * 60
    const visibleEndMinutes = visibleHoursRange.to * 60
    const visibleRangeMinutes = visibleEndMinutes - visibleStartMinutes
    top = ((startMinutes - visibleStartMinutes) / visibleRangeMinutes) * 100
  } else {
    top = (startMinutes / 1440) * 100
  }

  const width = 100 / groupSize
  const left = groupIndex * width

  return { top: `${top}%`, width: `${width}%`, left: `${left}%` }
}

export function isWorkingHour(day: Date, hour: number, workingHours: TWorkingHours) {
  const dayIndex = day.getDay() as keyof typeof workingHours
  const dayHours = workingHours[dayIndex]!
  return hour >= dayHours.from && hour < dayHours.to
}

export function getVisibleHours(visibleHours: TVisibleHours, singleDayEvents: IEvent[]) {
  let earliestEventHour = visibleHours.from
  let latestEventHour = visibleHours.to

  singleDayEvents.forEach(event => {
    const startHour = parseISO(event.startDate).getHours()
    const endTime = parseISO(event.endDate)
    const endHour = endTime.getHours() + (endTime.getMinutes() > 0 ? 1 : 0)
    if (startHour < earliestEventHour) earliestEventHour = startHour
    if (endHour > latestEventHour) latestEventHour = endHour
  })

  latestEventHour = Math.min(latestEventHour, 24)

  const hours = Array.from({ length: latestEventHour - earliestEventHour }, (_, i) => i + earliestEventHour)

  return { hours, earliestEventHour, latestEventHour }
}

// ================ Month view helper functions ================ //

/** Rotates a Sunday-first list of seven weekday items so `weekStartsOn` comes first. */
export function rotateWeekdays<T>(sundayFirst: readonly T[], weekStartsOn: TWeekStartsOn = 0): T[] {
  return [...sundayFirst.slice(weekStartsOn), ...sundayFirst.slice(0, weekStartsOn)]
}

/** Number of blank/leading cells before day 1 of `date`'s month in a `weekStartsOn`-first grid. */
export function leadingDays(date: Date, weekStartsOn: TWeekStartsOn = 0): number {
  return (new Date(date.getFullYear(), date.getMonth(), 1).getDay() - weekStartsOn + 7) % 7
}

export function getCalendarCells(selectedDate: Date, weekStartsOn: TWeekStartsOn = 0): ICalendarCell[] {
  const currentYear = selectedDate.getFullYear()
  const currentMonth = selectedDate.getMonth()

  const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate()

  const daysInMonth = getDaysInMonth(currentYear, currentMonth)
  const firstDayOfMonth = leadingDays(selectedDate, weekStartsOn)
  const daysInPrevMonth = getDaysInMonth(currentYear, currentMonth - 1)
  const totalDays = firstDayOfMonth + daysInMonth

  const prevMonthCells = Array.from({ length: firstDayOfMonth }, (_, i) => ({
    day: daysInPrevMonth - firstDayOfMonth + i + 1,
    currentMonth: false,
    date: new Date(currentYear, currentMonth - 1, daysInPrevMonth - firstDayOfMonth + i + 1),
  }))

  const currentMonthCells = Array.from({ length: daysInMonth }, (_, i) => ({
    day: i + 1,
    currentMonth: true,
    date: new Date(currentYear, currentMonth, i + 1),
  }))

  const nextMonthCells = Array.from({ length: (7 - (totalDays % 7)) % 7 }, (_, i) => ({
    day: i + 1,
    currentMonth: false,
    date: new Date(currentYear, currentMonth + 1, i + 1),
  }))

  return [...prevMonthCells, ...currentMonthCells, ...nextMonthCells]
}

export function calculateMonthEventPositions(multiDayEvents: IEvent[], singleDayEvents: IEvent[], selectedDate: Date, maxVisible = 3) {
  const year = selectedDate.getFullYear()
  const month = selectedDate.getMonth()
  const monthStart = new Date(year, month, 1)
  const monthEnd = new Date(year, month + 1, 0, 23, 59, 59, 999)
  const monthStartMs = monthStart.getTime()
  const monthEndMs = monthEnd.getTime()
  const daysInMonth = monthEnd.getDate()

  const eventPositions: { [key: string]: number } = {}
  // occupied[day][slot], day 0 = the 1st of the month.
  const occupied: boolean[][] = Array.from({ length: daysInMonth }, () => new Array<boolean>(maxVisible).fill(false))

  // Parse each event once; the sort comparators below only read numbers.
  const parse = (event: IEvent) => {
    const start = parseISO(event.startDate)
    const end = parseISO(event.endDate)
    return { event, start, end, startMs: start.getTime(), duration: differenceInDays(end, start) }
  }
  const multi = multiDayEvents.map(parse).sort((a, b) => b.duration - a.duration || a.startMs - b.startMs)
  const single = singleDayEvents.map(parse).sort((a, b) => a.startMs - b.startMs)

  for (const { event, start, end, startMs } of [...multi, ...single]) {
    const endMs = end.getTime()

    // Matches the old `eachDayOfInterval([]).every(...)` result: an invalid
    // date yields no days, so the first slot is taken without occupying any.
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      if (maxVisible > 0) eventPositions[event.id] = 0
      continue
    }

    const clampedStart = startMs < monthStartMs ? monthStart : start
    const clampedEnd = endMs > monthEndMs ? monthEnd : end
    // Any day outside the month has no slots, so the event can't be placed.
    if (clampedStart.getTime() > monthEndMs || clampedEnd.getTime() < monthStartMs) continue

    // A reversed range still covers the days between its ends, as
    // `eachDayOfInterval` treated it.
    const a = clampedStart.getDate() - 1
    const b = clampedEnd.getDate() - 1
    const first = Math.min(a, b)
    const last = Math.max(a, b)

    let position = -1
    for (let slot = 0; slot < maxVisible && position === -1; slot++) {
      let free = true
      for (let day = first; day <= last; day++) {
        if (occupied[day]![slot]) {
          free = false
          break
        }
      }
      if (free) position = slot
    }

    if (position !== -1) {
      for (let day = first; day <= last; day++) occupied[day]![position] = true
      eventPositions[event.id] = position
    }
  }

  return eventPositions
}

/** An event as one month-view day cell renders it. */
export type MonthCellEvent = IEvent & { position: number; isMultiDay: boolean }

/** Cheap local-date key; only compared against other `localDayKey`s. */
export function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function compareMonthCellEvents(a: MonthCellEvent, b: MonthCellEvent) {
  if (a.isMultiDay && !b.isMultiDay) return -1
  if (!a.isMultiDay && b.isMultiDay) return 1
  return a.position - b.position
}

/**
 * Buckets `events` into the month grid's day cells in one pass. Returns a map
 * keyed by `localDayKey(cell.date)` holding what `getMonthCellEvents` would
 * return for that cell (same membership and order). Cells with no events have
 * no entry.
 */
export function groupMonthEventsByDay(
  cells: ICalendarCell[],
  events: IEvent[],
  eventPositions: Record<string, number>,
): Map<string, MonthCellEvent[]> {
  const buckets = new Map<string, MonthCellEvent[]>()
  if (cells.length === 0) return buckets

  const cellKeys = new Set<string>()
  for (const cell of cells) cellKeys.add(localDayKey(cell.date))
  const gridStart = startOfDay(cells[0]!.date)
  const gridEnd = startOfDay(cells[cells.length - 1]!.date)

  const add = (key: string, item: MonthCellEvent) => {
    if (!cellKeys.has(key)) return
    const bucket = buckets.get(key)
    if (bucket) bucket.push(item)
    else buckets.set(key, [item])
  }

  for (const event of events) {
    const start = parseISO(event.startDate)
    const end = parseISO(event.endDate)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue

    const startKey = localDayKey(start)
    const endKey = localDayKey(end)
    const sameDay = startKey === endKey
    const item: MonthCellEvent = {
      ...event,
      position: eventPositions[event.id] ?? -1,
      isMultiDay: !sameDay || !!event.isAllDay,
    }

    if (sameDay) {
      add(startKey, item)
      continue
    }

    const firstDay = startOfDay(start)
    const lastDay = startOfDay(end)
    if (firstDay > lastDay) {
      // End before start: the old per-cell check matched both endpoint days.
      add(startKey, item)
      add(endKey, item)
      continue
    }

    const from = firstDay < gridStart ? gridStart : firstDay
    const to = lastDay > gridEnd ? gridEnd : lastDay
    for (
      let day = from;
      day <= to;
      day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
    ) {
      add(localDayKey(day), item)
    }
  }

  for (const bucket of buckets.values()) {
    if (bucket.length > 1) bucket.sort(compareMonthCellEvents)
  }
  return buckets
}

export function getMonthCellEvents(date: Date, events: IEvent[], eventPositions: Record<string, number>) {
  const eventsForDate = events.filter(event => {
    const eventStart = parseISO(event.startDate)
    const eventEnd = parseISO(event.endDate)
    return (date >= eventStart && date <= eventEnd) || isSameDay(date, eventStart) || isSameDay(date, eventEnd)
  })

  return eventsForDate
    .map(event => ({
      ...event,
      position: eventPositions[event.id] ?? -1,
      isMultiDay: !isSameDay(parseISO(event.startDate), parseISO(event.endDate)) || !!event.isAllDay,
    }))
    .sort((a, b) => {
      if (a.isMultiDay && !b.isMultiDay) return -1
      if (!a.isMultiDay && b.isMultiDay) return 1
      return a.position - b.position
    })
}
