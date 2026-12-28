import { ReadProblem } from '@beautinique/frontend-app-shell';
import { dayWords, districtHref } from '@beautinique/frontend-areas';
import { Badge, Link, Skeleton } from '@beautinique/frontend-components';
import { DataTable, type DataColumn } from '@beautinique/frontend-data-table';
import { inviteHref, ROLE_NAMES, STAFF_PATH } from '@beautinique/frontend-staff';
import type { RouteOutput } from '@beautinique/shared-contracts';
import type { UseQueryResult } from '@tanstack/react-query';

import type { SuperAdminClient } from './client.ts';
import { NO_ONE } from './place-staff.tsx';
import { useSuperAdminClient } from './super-admin.tsx';

// A state's escalations (D-541 rule 7, D-547 rule 3): what of its staff somebody has to put right.
// The server works them out from the roles as they are, so a row goes by itself once it is put
// right. Orders, delivery and returns add theirs in their own phases.

type StateStaff = RouteOutput<SuperAdminClient['stateStaff']['route']>;
type Escalation = StateStaff['escalations'][number];

const placeOf = ({ district, subDistrict }: Escalation): string =>
  subDistrict === null ? district.name : `${subDistrict.name}, ${district.name}`;

const whatOf = ({ kind, role }: Escalation): string =>
  kind === 'endsSoon' ? `The role of ${ROLE_NAMES[role]} ends soon` : NO_ONE[role];

/** Where it is put right: a district's Admins are its Super Admin's to give, on its own page. */
function NextStep({ stateCode, row }: { stateCode: number; row: Escalation }) {
  const { kind, role, district } = row;
  if (role === 'admin') return <Link href={districtHref(district.code)}>Open {district.name}</Link>;
  return kind === 'endsSoon' ? (
    <Link href={`${STAFF_PATH}?role=${role}`}>Change the last day</Link>
  ) : (
    <Link
      href={inviteHref(role, { state: stateCode, district: district.code })}
      aria-label={`Invite: ${ROLE_NAMES[role]} of ${district.name}`}
    >
      Invite
    </Link>
  );
}

export function EscalationsTab({
  stateCode,
  page,
}: {
  stateCode: number;
  page: UseQueryResult<StateStaff>;
}) {
  const client = useSuperAdminClient();
  const columns: DataColumn<Escalation>[] = [
    { id: 'place', header: 'Where', isRowHeader: true, cell: placeOf },
    {
      id: 'what',
      header: 'What',
      cell: (row) => (
        <Badge tone="warning" dot>
          {whatOf(row)}
        </Badge>
      ),
    },
    {
      id: 'who',
      header: 'Who',
      cell: ({ kind, name, lastDay }) =>
        kind === 'endsSoon' && lastDay !== null
          ? `${name ?? 'No name yet'}, last day ${dayWords(lastDay)}`
          : 'Nobody',
    },
    {
      id: 'next',
      header: 'Next step',
      cell: (row) => <NextStep stateCode={stateCode} row={row} />,
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-foreground-muted">
        What someone has to put right in the staff of this state. A row goes by itself once it is.
      </p>
      <ReadProblem page={page} route={client.stateStaff.route} what="The escalations" />
      {page.isPending ? (
        <div aria-busy="true">
          <p role="status" className="sr-only">
            Loading the escalations
          </p>
          <Skeleton className="h-48 w-full" />
        </div>
      ) : page.data === undefined ? null : (
        <DataTable
          label="Escalations"
          columns={columns}
          rows={page.data.escalations}
          rowKey={({ kind, role, district, subDistrict, name, lastDay }) =>
            [kind, role, district.code, subDistrict?.code, name, lastDay].join(' ')
          }
          rowLabel={(row) => `${placeOf(row)}: ${whatOf(row)}`}
          empty="Nothing to put right: every district has a Super Admin, and every sub-district that is on has an Admin."
        />
      )}
    </div>
  );
}
