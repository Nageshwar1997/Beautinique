// The date pickers on an entry of their own, `@beautinique/frontend-components/date-picker` (D-517):
// an app that shows a calendar only on a lazy page imports it from here, so react-aria's calendar
// comes with that page and not with the app's first load (D-506).
export {
  DatePicker,
  DateRangePicker,
  INDIA_TIME_ZONE,
  todayInIndia,
  type DatePickerProps,
  type DateRange,
  type DateRangePickerProps,
} from '../date-picker.tsx';
