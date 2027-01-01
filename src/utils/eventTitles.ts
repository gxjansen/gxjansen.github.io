/**
 * Page titles for /events/<id>/ and the online/in-person split shared with the
 * Event JSON-LD (src/js/jsonLD.ts).
 *
 * Titles must be unique across the event pages: several events repeat under
 * one name in a year (monthly user groups, evening courses), so the title
 * carries the month, then the full date, then the topic, whichever is the
 * first that tells the pages apart.
 */

export interface EventTitleInput {
  id: string;
  name: string;
  date: string;
  city: string;
  country: string;
  topic?: string;
}

/**
 * True for events without a physical venue. The events data marks them with
 * no country and a city such as "Online event", "Virtual" or "Webinar".
 */
export function isOnlineEvent(event: {
  city: string;
  country: string;
}): boolean {
  if (event.country) return false;
  return /online|virtual|webinar/i.test(event.city);
}

/** "online", "Delft, NL" or just the city when the country is unknown. */
export function eventPlace(event: { city: string; country: string }): string {
  if (isOnlineEvent(event)) return "online";
  return event.country ? `${event.city}, ${event.country}` : event.city;
}

type Precision = "month" | "day" | "topic";

function datePart(event: EventTitleInput, precision: Precision): string {
  const date = new Date(event.date);
  const year = String(date.getUTCFullYear());
  const nameHasYear = event.name.includes(year);
  const options: Intl.DateTimeFormatOptions = {
    timeZone: "UTC",
    month: "long",
    ...(precision === "month" ? {} : { day: "numeric" }),
    ...(nameHasYear ? {} : { year: "numeric" }),
  };
  return date.toLocaleDateString("en-US", options);
}

function buildTitle(event: EventTitleInput, precision: Precision): string {
  const name =
    precision === "topic" && event.topic
      ? `${event.name}: ${event.topic}`
      : event.name;
  return `${name}, ${datePart(event, precision)} (${eventPlace(event)}) | Events`;
}

/**
 * Title per event id, unique wherever the data allows it. Each event gets the
 * least detailed title that no other event shares.
 */
export function eventPageTitles(
  events: EventTitleInput[],
): Map<string, string> {
  const titles = new Map<string, string>();
  let pending = events;
  for (const precision of ["month", "day", "topic"] as const) {
    const byTitle = new Map<string, EventTitleInput[]>();
    for (const event of pending) {
      const title = buildTitle(event, precision);
      byTitle.set(title, [...(byTitle.get(title) ?? []), event]);
    }
    const clashing: EventTitleInput[] = [];
    for (const [title, group] of byTitle) {
      if (group.length === 1 || precision === "topic") {
        for (const event of group) titles.set(event.id, title);
      } else {
        clashing.push(...group);
      }
    }
    pending = clashing;
  }
  return titles;
}
