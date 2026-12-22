import { SubDistrictPage as AreaSubDistrictPage, districtHref } from '@beautinique/frontend-areas';

/** A sub-district's page, the one Admin has (D-537 rule 3); it leads up to its district. */
export function SubDistrictPage() {
  return <AreaSubDistrictPage districtHref={districtHref} />;
}
