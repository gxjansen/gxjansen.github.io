/**
 * The live half of /now (the NowLive server island and /now.md): four
 * independent sources, each with its own deadline. A source that is slower
 * than the deadline renders its empty (or snapshot) state, so it drops only
 * its own card instead of holding back the whole island.
 */
import { activitySeed, type ActivityItem } from "@data/homeContent";
import { withDeadline } from "./async";
import { getActivity } from "./sifaActivity";
import { getReading, type ReadingData } from "./bookhive";
import { getPhotoGalleries, type PhotoGallery } from "./grainPhotos";
import { getListening, snapshotListening, type Listening } from "./teal";

/**
 * Per-section deadline (ms). Above the 6-8 s per-request timeouts so a single
 * slow request still lands, well below the client's 15 s "unavailable" switch
 * in now.astro.
 */
export const SECTION_DEADLINE_MS = 10_000;

export interface NowLiveData {
  activity: ActivityItem[];
  reading: ReadingData;
  photos: PhotoGallery[];
  listening: Listening;
}

export interface NowLiveOptions {
  photos: number;
  listening: number;
  deadlineMs?: number;
}

export async function getNowLive(opts: NowLiveOptions): Promise<NowLiveData> {
  const ms = opts.deadlineMs ?? SECTION_DEADLINE_MS;
  const [activity, reading, photos, listening] = await Promise.all([
    withDeadline(getActivity(), ms, activitySeed),
    withDeadline(getReading(), ms, { active: [], recent: [] }),
    withDeadline(getPhotoGalleries(opts.photos), ms, []),
    withDeadline(
      getListening(opts.listening),
      ms,
      snapshotListening(opts.listening),
    ),
  ]);
  return { activity, reading, photos, listening };
}
