<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useCalendarStore } from '@/stores/calendar'
import { useCalendarGrid } from '@/calendar/composables/useCalendarGrid'
import { useEventPositioning } from '@/calendar/composables/useEventPositioning'
import DayCell from '@/calendar/components/month-view/DayCell.vue'
import type { IEvent } from '@/calendar/interfaces'
import { useCalendarLabels } from '@/calendar/labels'
import { useCalendarCustomization, useWeekStartsOn } from '@/calendar/customization'
import { groupMonthEventsByDay, localDayKey, rotateWeekdays, type MonthCellEvent } from '@/calendar/helpers'

const labels = useCalendarLabels()
const customization = useCalendarCustomization()
const weekStartsOn = useWeekStartsOn()

const props = defineProps<{
  singleDayEvents: IEvent[]
  multiDayEvents: IEvent[]
}>()

const emit = defineEmits<{
  openDetails: [event: IEvent]
  selectDay: [date: Date]
}>()

const store = useCalendarStore()

const selectedDate = toRef(() => store.selectedDate)
const multiDayEvents = toRef(() => props.multiDayEvents)
const singleDayEvents = toRef(() => props.singleDayEvents)

const { cells } = useCalendarGrid(selectedDate, weekStartsOn)
const maxEventsPerDayCell = computed(() => customization.value.maxEventsPerDayCell)
const { eventPositions } = useEventPositioning(
  multiDayEvents,
  singleDayEvents,
  selectedDate,
  maxEventsPerDayCell,
)

// Bucket every event into its day cells once, instead of each of the 35-42
// cells scanning the whole month.
const cellEventsByDay = computed(() =>
  groupMonthEventsByDay(
    cells.value,
    [...props.multiDayEvents, ...props.singleDayEvents],
    eventPositions.value,
  ),
)

/** Shared so empty cells keep a stable prop and skip re-rendering. */
const NO_EVENTS: MonthCellEvent[] = []

const WEEK_DAYS = computed(() => rotateWeekdays([
  labels.value.weekdaySun, labels.value.weekdayMon, labels.value.weekdayTue,
  labels.value.weekdayWed, labels.value.weekdayThu, labels.value.weekdayFri,
  labels.value.weekdaySat,
], weekStartsOn.value))
</script>

<template>
  <div>
    <div class="grid grid-cols-7 divide-x">
      <div v-for="day in WEEK_DAYS" :key="day" class="flex items-center justify-center py-2">
        <span class="text-xs font-medium text-muted-foreground">{{ day }}</span>
      </div>
    </div>

    <div class="grid grid-cols-7 overflow-hidden">
      <DayCell
        v-for="cell in cells"
        :key="cell.date.toISOString()"
        :cell="cell"
        :cell-events="cellEventsByDay.get(localDayKey(cell.date)) ?? NO_EVENTS"
        @open-details="emit('openDetails', $event)"
        @select-day="emit('selectDay', $event)"
      />
    </div>
  </div>
</template>
