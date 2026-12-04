import { SERVICES, type Service } from '@beautinique/shared-contracts';

// A subscriber is the service that takes an event (`finance`), or one of its handlers when a
// service has more than one way in (`catalog.reviews`). Its name is the key of its deliveries in
// the outbox and of its records in `processed_events`.
const SUBSCRIBER = /^([a-z]+)(\.[a-z][A-Za-z0-9]{0,63})?$/;
// Of any value: a name that did not match (no service at all) is not in it either.
const SERVICE_NAMES: ReadonlySet<unknown> = new Set(SERVICES);

/** The service of a subscriber, or a `RangeError` when the name is not one. */
export function subscriberService(subscriber: string): Service {
  const service = SUBSCRIBER.exec(subscriber)?.[1];
  if (!SERVICE_NAMES.has(service)) {
    throw new RangeError(
      `The subscriber ${subscriber} is not <service> or <service>.<name>, with a service of the list.`,
    );
  }
  return service as Service;
}
