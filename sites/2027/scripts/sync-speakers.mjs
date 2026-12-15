// Pulls the speakers listed in src/data/speaker-picks.yaml from pretalx and
// writes what the /speakers page needs. Safe to re-run; commit the result.
//
//   PRETALX_TOKEN=... pnpm sync-speakers
//
// Writes src/data/speakers.pretalx.yaml and photos in images/speakers/pretalx/.
// Only public fields are saved. The token can also read emails, reviews and
// internal notes, so never add those here.
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { Agent } from "@atproto/api";
import { z } from "zod";
import { parse, stringify } from "yaml";

const API = "https://cfp.atmosphereconf.org/api/events/atmoco2027";
// The "Atmosphere Account" speaker question.
const ACCOUNT_QUESTION = 2;
const TRACKS = new Set(["build", "create", "inform", "govern"]);

const root = new URL("../", import.meta.url);
const photoDir = new URL("images/speakers/pretalx/", root);
const outFile = new URL("src/data/speakers.pretalx.yaml", root);
const speakerPicks = parse(
	await readFile(new URL("src/data/speaker-picks.yaml", root), "utf8"),
);

const token = process.env.PRETALX_TOKEN;
if (!token) {
	console.error("Set PRETALX_TOKEN to a pretalx API token for atmoco2027.");
	process.exit(1);
}

// The server rejects requests without a User-Agent, and its pagination links
// come back as http://, which drops the token on redirect.
const headers = {
	Authorization: `Token ${token}`,
	Accept: "application/json",
	"User-Agent": "atmosphereconf-site/speakers-sync",
};

const bluesky = new Agent("https://public.api.bsky.app");

const id = z.union([z.number(), z.string().min(1)]);
const reference = z.union([id, z.object({ id }).transform((item) => item.id)]);
const codeReference = z.union([
	z.string().min(1),
	z.object({ code: z.string().min(1) }).transform((item) => item.code),
]);
const localized = z.union([
	z.string(),
	z
		.record(z.string(), z.string())
		.transform((values) => values.en ?? Object.values(values)[0])
		.pipe(z.string()),
]);
const namedItem = z.object({ id, name: localized });
const answerSchema = z.object({
	question: reference,
	person: z.union([codeReference, reference]).nullish(),
	answer: z.string().nullish(),
});
const speakerSchema = z.object({
	name: z.string().nullish(),
	biography: z.string().nullish(),
	avatar_url: z.url().nullish(),
	submissions: z.array(codeReference).default([]),
});
const slotSchema = z.object({
	start: z.iso.datetime({ offset: true }).nullish(),
	room: z.union([id, namedItem]).nullish(),
});
const submissionSchema = z.object({
	state: z.string(),
	title: z.string(),
	track: reference.nullish(),
	slots: z.array(z.union([id, slotSchema])).nullish(),
});

async function get({ url, schema }) {
	const res = await fetch(url.replace(/^http:/, "https:"), { headers });
	if (!res.ok) {
		throw new Error(`${res.status} ${res.statusText} for ${url}`);
	}
	return schema.parse(await res.json());
}

async function getAll({ path, schema }) {
	const pageSchema = z.object({
		results: z.array(schema),
		next: z.url().nullish(),
	});
	const results = [];
	let url = `${API}${path}${path.includes("?") ? "&" : "?"}limit=100`;
	while (url) {
		const page = await get({ url, schema: pageSchema });
		results.push(...page.results);
		url = page.next;
	}
	return results;
}

function accountFromAnswer(raw) {
	const value = String(raw ?? "").trim();
	const account =
		value.match(/^https?:\/\/bsky\.app\/profile\/([^/?#\s]+)/i)?.[1] ?? value;
	if (account.startsWith("did:")) {
		return account;
	}
	return account.replace(/^@/, "").toLowerCase();
}

async function savePhoto({ slug, avatarUrl }) {
	await mkdir(photoDir, { recursive: true });
	for (const file of await readdir(photoDir)) {
		if (file.startsWith(`${slug}.`)) {
			await rm(new URL(file, photoDir));
		}
	}
	if (!avatarUrl) {
		return undefined;
	}
	const res = await fetch(avatarUrl.replace(/^http:/, "https:"), {
		headers: { "User-Agent": headers["User-Agent"] },
	});
	if (!res.ok) {
		throw new Error(`${res.status} fetching photo for ${slug}`);
	}
	const type = res.headers.get("content-type") ?? "";
	const ext =
		{ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[
			type.split(";")[0]
		] ?? avatarUrl.split("?")[0].split(".").pop().toLowerCase();
	if (!["jpg", "jpeg", "png", "webp"].includes(ext)) {
		throw new Error(`Unexpected photo type "${type}" for ${slug}`);
	}
	const file = `${slug}.${ext}`;
	await writeFile(
		new URL(file, photoDir),
		Buffer.from(await res.arrayBuffer()),
	);
	return file;
}

const [tracks, rooms, answers] = await Promise.all([
	getAll({ path: "/tracks/", schema: namedItem }),
	getAll({ path: "/rooms/", schema: namedItem }),
	getAll({ path: "/answers/", schema: answerSchema }),
]);
const trackKey = new Map(
	tracks.map((track) => [track.id, track.name.trim().toLowerCase()]),
);
const roomName = new Map(rooms.map((room) => [room.id, room.name]));
const peopleByAccount = new Map();
for (const answer of answers) {
	if (answer.question !== ACCOUNT_QUESTION) {
		continue;
	}
	const { person } = answer;
	const account = accountFromAnswer(answer.answer);
	if (!person || !account) {
		continue;
	}
	if (!peopleByAccount.has(account)) {
		peopleByAccount.set(account, new Set());
	}
	peopleByAccount.get(account).add(person);
}

async function matchSpeaker(pick) {
	const { data: profile } = await bluesky.getProfile({
		actor: pick.did,
	});
	if (profile.did !== pick.did) {
		throw new Error(`DID mismatch for ${pick.slug}`);
	}
	const handle =
		profile.handle === "handle.invalid" ? undefined : profile.handle;
	let people = peopleByAccount.get(pick.did);

	// Older answers contain handles. Only resolve public roster handles, and
	// require the reverse lookup to agree before using a Pretalx record.
	if (!people && handle && peopleByAccount.has(handle)) {
		const { data: identity } = await bluesky.resolveHandle({
			handle,
		});
		if (identity.did !== pick.did) {
			throw new Error(`Handle no longer belongs to ${pick.slug}`);
		}
		people = peopleByAccount.get(handle);
	}
	if (!people) {
		const message = `No Pretalx match for ${pick.slug} (${pick.did})`;
		if (!pick.name) {
			throw new Error(message);
		}
		console.warn(`${message}; using the manual profile.`);
		return { pick, handle };
	}
	if (people.size > 1) {
		throw new Error(
			`Multiple Pretalx speakers match ${pick.slug} (${pick.did})`,
		);
	}
	const [code] = people;
	return { pick, handle, code };
}

async function firstScheduledSlot(slots) {
	for (const ref of slots ?? []) {
		const slot = id.safeParse(ref).success
			? await get({
					url: `${API}/slots/${encodeURIComponent(ref)}/`,
					schema: slotSchema,
				})
			: ref;
		if (slot.start) {
			return slot;
		}
	}
	return undefined;
}

async function toTalk(submission) {
	const key = trackKey.get(submission.track);
	const slot = await firstScheduledSlot(submission.slots);
	const room = slot?.room;
	return {
		title: submission.title,
		track: TRACKS.has(key) ? key : undefined,
		start: slot?.start,
		room: roomName.get(room?.id ?? room) ?? room?.name,
	};
}

// The page shows one talk per speaker: the one set in speaker-picks.yaml, or
// else the earliest scheduled confirmed talk.
async function pickTalk({ pick, speaker }) {
	const codes = pick.submission ? [pick.submission] : speaker.submissions;
	const submissions = await Promise.all(
		codes.map((code) =>
			get({
				url: `${API}/submissions/${encodeURIComponent(code)}/`,
				schema: submissionSchema,
			}),
		),
	);
	const talks = await Promise.all(
		submissions
			.filter((submission) => submission.state === "confirmed")
			.map(toTalk),
	);
	talks.sort(
		(first, second) =>
			(first.start ? Date.parse(first.start) : Infinity) -
			(second.start ? Date.parse(second.start) : Infinity),
	);
	if (talks.length > 1) {
		console.log(
			`${pick.slug} has ${talks.length} talks; showing "${talks[0].title}". Set \`submission\` in speaker-picks.yaml to choose another.`,
		);
	}
	return talks[0];
}

// Resolve the whole roster before replacing any photos.
const matches = await Promise.all(speakerPicks.map(matchSpeaker));
const speakers = {};
for (const { pick, handle, code } of matches) {
	if (!code) {
		speakers[pick.slug] = { handle };
		continue;
	}
	const speaker = await get({
		url: `${API}/speakers/${encodeURIComponent(code)}/`,
		schema: speakerSchema,
	});
	speakers[pick.slug] = {
		name: speaker.name?.trim() || undefined,
		// Markdown, rendered on the page.
		bio: speaker.biography?.replace(/\r\n/g, "\n").trim() || undefined,
		handle,
		photo: await savePhoto({ slug: pick.slug, avatarUrl: speaker.avatar_url }),
		// TODO: Uncomment when we release the talks.
		// talk: await pickTalk({ pick, speaker }),
	};
	const { photo, bio } = speakers[pick.slug];
	console.log(
		`${pick.slug}: ${[
			photo ? "photo" : "no photo",
			bio ? "bio" : "no bio",
			handle ? "handle" : "no handle",
		].join(", ")}`,
	);
}

await writeFile(
	outFile,
	"# Generated by running pnpm sync-speakers. Do not edit by hand.\n" +
		stringify(speakers),
);
console.log(`Wrote ${Object.keys(speakers).length} speakers.`);
