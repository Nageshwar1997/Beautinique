export { inviteHref, STAFF_PATH } from './address.ts';
export { STAFF_ROUTES, type StaffClient } from './client.ts';
export { FindPeople, PeopleTab, type FindPeopleProps, type PeopleTabProps } from './people.tsx';
export { lastDayField, lastDayMax, nameOf, type StaffMember } from './parts.ts';
export {
  StaffProvider,
  useGivenRoles,
  useReadPageAgain,
  type StaffProviderProps,
} from './provider.tsx';
export { ROLE_NAMES, underRole } from './role-names.ts';
export { StaffPage, type StaffPageProps, type StaffPageTab } from './staff-page.tsx';

// What a seller's own Staff page is made of too (D-554): it has other roles and no places.
export {
  FormButtons,
  FormDialog,
  TakeAwayDialog,
  useLast,
  type FormDialogProps,
  type TakeAwayDialogProps,
} from './dialogs.tsx';
export {
  EmptyNote,
  ListLoading,
  StaffFrame,
  type StaffFrameProps,
  type StaffView,
} from './frame.tsx';
export {
  InviteList,
  invitedToast,
  type InviteCalls,
  type InviteListProps,
  type WaitingInvite,
} from './invite-list.tsx';
export {
  LastDayField,
  PersonFields,
  personChecks,
  RoleField,
  type PersonFieldsProps,
} from './person-fields.tsx';
