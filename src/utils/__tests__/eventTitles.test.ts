import { describe, expect, it } from "vitest";
import { eventsData } from "../../data/events";
import { eventPageTitles, eventPlace, isOnlineEvent } from "../eventTitles";

const ev = (over: Partial<Parameters<typeof eventPageTitles>[0][0]> = {}) => ({
  id: "x",
  name: "Spryker User Group",
  date: "2024-05-28",
  city: "Online event",
  country: "",
  topic: "",
  ...over,
});

describe("isOnlineEvent / eventPlace", () => {
  it("treats country-less online, virtual and webinar events as online", () => {
    for (const city of ["Online event", "Virtual", "Webinar"]) {
      expect(isOnlineEvent({ city, country: "" })).toBe(true);
      expect(eventPlace({ city, country: "" })).toBe("online");
    }
  });

  it("keeps city and country for in-person events", () => {
    expect(isOnlineEvent({ city: "Delft", country: "NL" })).toBe(false);
    expect(eventPlace({ city: "Delft", country: "NL" })).toBe("Delft, NL");
    expect(eventPlace({ city: "Somewhere", country: "" })).toBe("Somewhere");
  });
});

describe("eventPageTitles", () => {
  it("uses the month and place", () => {
    const titles = eventPageTitles([ev()]);
    expect(titles.get("x")).toBe(
      "Spryker User Group, May 2024 (online) | Events",
    );
  });

  it("does not repeat a year the name already has", () => {
    const titles = eventPageTitles([
      ev({
        name: "AtmosphereConf 2027",
        date: "2027-04-29",
        city: "Amersfoort",
        country: "NL",
      }),
    ]);
    expect(titles.get("x")).toBe(
      "AtmosphereConf 2027, April (Amersfoort, NL) | Events",
    );
  });

  it("adds the day, then the topic, when the month is not enough", () => {
    const titles = eventPageTitles([
      ev({
        id: "a",
        name: "T3con19",
        date: "2019-10-17",
        city: "The Hague",
        country: "NL",
        topic: "Dream Team",
      }),
      ev({
        id: "b",
        name: "T3con19",
        date: "2019-10-17",
        city: "The Hague",
        country: "NL",
        topic: "Culture",
      }),
      ev({
        id: "c",
        name: "T3con19",
        date: "2019-10-03",
        city: "The Hague",
        country: "NL",
      }),
    ]);
    expect(titles.get("c")).toBe(
      "T3con19, October 3, 2019 (The Hague, NL) | Events",
    );
    expect(titles.get("a")).toBe(
      "T3con19: Dream Team, October 17, 2019 (The Hague, NL) | Events",
    );
    expect(titles.get("b")).toContain("T3con19: Culture");
  });

  it("gives every event in the site data its own title", () => {
    const titles = eventPageTitles(eventsData);
    expect(titles.size).toBe(eventsData.length);
    const seen = new Map<string, string>();
    for (const [id, title] of titles) {
      expect(
        seen.get(title),
        `"${title}" on ${id} and ${seen.get(title)}`,
      ).toBeUndefined();
      seen.set(title, id);
    }
  });
});
