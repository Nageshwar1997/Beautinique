// The UI components of every app (D-498): react-aria-components for behaviour and accessibility,
// Tailwind with the tokens of `frontend-styles` for the look, `motion` for the way things come and go.
export const PACKAGE_NAME = '@beautinique/frontend-components';

export { cn, tv, MERGE_CONFIG } from './merge.ts';
export {
  UiProvider,
  useMotionPreset,
  useReducedMotionWish,
  type UiProviderProps,
} from './provider.tsx';

export {
  Button,
  IconButton,
  buttonStyles,
  type ButtonProps,
  type ButtonSize,
  type ButtonVariant,
  type IconButtonProps,
} from './button.tsx';
export { Link, linkStyles, type LinkProps } from './link.tsx';
export { Badge, type BadgeProps, type BadgeTone } from './badge.tsx';
export { Divider, type DividerProps } from './divider.tsx';
export { Spinner, type SpinnerProps } from './spinner.tsx';

export {
  CodeInput,
  Field,
  FieldRow,
  PasswordField,
  TextArea,
  TextField,
  fieldStyles,
  type CodeInputProps,
  type FieldControlProps,
  type FieldProps,
  type FieldRowProps,
  type PasswordFieldProps,
  type TextAreaProps,
  type TextFieldProps,
} from './field.tsx';

export {
  Dialog,
  Sheet,
  type DialogProps,
  type DialogSize,
  type OverlayProps,
  type SheetProps,
} from './dialog.tsx';
export {
  Menu,
  MenuItem,
  MenuSection,
  MenuSeparator,
  Popover,
  Tooltip,
  TooltipTrigger,
  type MenuItemProps,
  type MenuProps,
  type MenuSectionProps,
  type PopoverProps,
  type TooltipProps,
} from './popover.tsx';
export { DialogTrigger, MenuTrigger, SubmenuTrigger } from 'react-aria-components';

export {
  DEFAULT_TOAST_TIMEOUT,
  ToastRegion,
  createToastQueue,
  toastTimeout,
  useToasts,
  type Toast,
  type ToastAction,
  type ToastContent,
  type ToastQueue,
  type ToastRegionProps,
  type ToastTone,
} from './toast.tsx';
export {
  Alert,
  ProgressBar,
  Skeleton,
  type AlertProps,
  type AlertTone,
  type ProgressBarProps,
  type SkeletonProps,
} from './feedback.tsx';
export {
  THEME_CHOICES,
  THEME_STORAGE_KEY,
  ThemeButton,
  ThemeToggle,
  readThemeChoice,
  setThemeChoice,
  systemTheme,
  useThemeChoice,
  type ThemeChoice,
  type ThemeToggleProps,
} from './theme.tsx';
export {
  Checkbox,
  Radio,
  RadioGroup,
  type CheckboxProps,
  type RadioGroupProps,
  type RadioLook,
  type RadioProps,
} from './choice.tsx';
export {
  ComboBox,
  Select,
  type ComboBoxProps,
  type MultipleSelectProps,
  type PickerOption,
  type SelectProps,
  type SingleSelectProps,
} from './select.tsx';
export {
  DatePicker,
  DateRangePicker,
  INDIA_TIME_ZONE,
  todayInIndia,
  type DatePickerProps,
  type DateRange,
  type DateRangePickerProps,
} from './date-picker.tsx';
export { ColorPicker, type ColorPickerProps } from './color-picker.tsx';
export {
  HierarchySelect,
  type HierarchyOption,
  type HierarchySelectProps,
  type MultipleHierarchySelectProps,
  type SingleHierarchySelectProps,
} from './hierarchy-select.tsx';
export {
  FileUpload,
  formatFileSize,
  type FileUploadItem,
  type FileUploadProps,
  type FileUploadState,
  type FileUploadType,
} from './file-upload.tsx';
