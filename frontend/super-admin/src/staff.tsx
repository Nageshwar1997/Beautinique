import { StaffPage } from '@beautinique/frontend-staff';

/**
 * The Staff page (D-547): a State Admin's Super Admins and a Super Admin's Admins, with those of the
 * roles that Master made under them. The server says whose role the person may give, and where.
 */
export function Staff() {
  return <StaffPage about="The people whose role you give, in your own area." />;
}
