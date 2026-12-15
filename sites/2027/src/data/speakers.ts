import type { ImageMetadata } from "astro";
import type { IconName } from "../components/site/Icon.astro";
import { getCollection } from "astro:content";
import { parse } from "yaml";
import synced from "./speakers.pretalx.yaml?raw";

export const tracks = {
	build: { label: "Build", icon: "building-blocks" },
	create: { label: "Create", icon: "magic-wand" },
	inform: { label: "Inform", icon: "microphone" },
	govern: { label: "Govern", icon: "scales" },
} as const satisfies Record<string, { label: string; icon: IconName }>;

export type Track = keyof typeof tracks;

const isTrack = (value: string | undefined): value is Track =>
	value !== undefined && value in tracks;

/** Set to "/schedule" once that page exists to show "View in schedule" buttons. */
export const schedulePath: string | undefined = undefined;

export interface Talk {
	title: string;
	/** ISO start time. Leave out while the slot is unconfirmed. */
	start?: string;
	room?: string;
}

export interface Speaker {
	did: string;
	slug: string;
	name: string;
	role: string;
	handle?: string;
	track: Track;
	photo?: ImageMetadata;
	bio?: string;
	/** Leave out while the speaker is still preparing their talk. */
	talk?: Talk;
}

interface SyncedSpeaker {
	name?: string;
	bio?: string;
	handle?: string;
	photo?: string;
	talk?: Talk & { track?: string };
}

// Pretalx photos from `pnpm sync-speakers`, then hand-added fallbacks named
// after the speaker's slug.
const pretalxPhotos = import.meta.glob<{ default: ImageMetadata }>(
	"../../images/speakers/pretalx/*.{jpg,jpeg,png,webp}",
	{ eager: true },
);
const fallbackPhotos = import.meta.glob<{ default: ImageMetadata }>(
	"../../images/speakers/*.{jpg,jpeg,png,webp}",
	{ eager: true },
);
const photoFor = ({ slug, file }: { slug: string; file?: string }) =>
	(file && pretalxPhotos[`../../images/speakers/pretalx/${file}`]?.default) ||
	Object.entries(fallbackPhotos).find(([path]) =>
		path.startsWith(`../../images/speakers/${slug}.`),
	)?.[1].default;

const syncedSpeakers: Record<string, SyncedSpeaker | undefined> = parse(synced);

/** Pretalx first, hand-written picks to fill the gaps. */
export const speakers: Speaker[] = (await getCollection("speakerPicks"))
	.map(({ data }) => data)
	.toSorted((first, second) => first.order - second.order)
	.map((pick) => {
		const fromPretalx = syncedSpeakers[pick.slug] ?? {};
		const { talk } = fromPretalx;
		return {
			slug: pick.slug,
			did: pick.did,
			name: fromPretalx.name ?? pick.name ?? pick.slug,
			role: pick.role,
			handle: fromPretalx.handle,
			track: isTrack(talk?.track) ? talk.track : pick.track,
			photo: photoFor({ slug: pick.slug, file: fromPretalx.photo }),
			bio: fromPretalx.bio ?? pick.bio,
			talk,
		};
	});

/** "Thu 29 Apr · 11:00", always in conference time. */
export function formatSlot(start: string) {
	const date = new Date(start);
	const zone = { timeZone: "Europe/Amsterdam" } as const;
	const day = date.toLocaleDateString("en-GB", {
		...zone,
		weekday: "short",
		day: "numeric",
		month: "short",
	});
	const time = date.toLocaleTimeString("en-GB", {
		...zone,
		hour: "2-digit",
		minute: "2-digit",
	});
	return `${day.replace(",", "")} · ${time}`;
}
