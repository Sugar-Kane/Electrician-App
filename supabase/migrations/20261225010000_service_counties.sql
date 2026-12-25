-- Counties a business serves (Adam's request, 2026-12-25).
--
-- A service area used to be only a radius around the business address
-- (service_settings.automatic_booking_radius_miles), and a radius cannot say
-- "Orange County only": one wide enough to reach San Clemente also reaches
-- Long Beach, Riverside and Corona. When service_counties is set, calls, texts
-- and the website book only addresses that Google places in one of these
-- counties, and offer anyone else a callback. Empty keeps the radius, which is
-- every business except the one below.
--
-- Names are compared the way Google writes them in administrative_area_level_2
-- ("Orange County"); "Orange" matches too (src/lib/booking-tool-rules.ts).

alter table public.service_settings
  add column if not exists service_counties text[] not null default '{}';

comment on column public.service_settings.service_counties is
  'Counties this business serves, as Google names them ("Orange County"). Empty: the automatic booking radius decides.';

-- Pacific Plains Electric: Orange County only, from its new business address,
-- 402 S Earlham St, Orange, CA 92869 (Adam's decision, 2026-12-25). The address
-- prints on new contracts and invoices and starts each day's route; documents
-- already generated keep the address they were printed with. Matched by slug,
-- so replaying this on a database without that business changes nothing.
update public.service_settings as settings
set service_counties = array['Orange County']
from public.organizations as organization
where organization.id = settings.organization_id
  and organization.slug = 'pacific-plains-electric';

update public.organizations
set base_address_line_1 = '402 S Earlham St',
    base_city = 'Orange',
    base_state = 'CA',
    base_postal_code = '92869'
where slug = 'pacific-plains-electric';
