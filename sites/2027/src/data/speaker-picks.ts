// The roster sets display order, identity, role and fallback details.
// The sync fills in public profiles and confirmed talks. Until a talk is
// confirmed, the page shows "Talk preparation in progress" and uses `track`.
//
// This file is read by scripts/sync-speakers.mjs with Node's type stripping,
// so keep it import-free and stick to erasable TypeScript.

export type TrackKey = "build" | "create" | "inform" | "govern";

export interface SpeakerPick {
	slug: string;
	/** Stable identity for the Pretalx match and profile link. */
	did: `did:${string}`;
	/** Pretalx submission code to show. Without it, the sync picks one. */
	submission?: string;
	role: string;
	/** Used until the pretalx talk is confirmed. */
	track: TrackKey;
	/** Fallbacks for speakers missing from pretalx, or missing these fields there. */
	name?: string;
	/** Markdown. */
	bio?: string;
}

export const speakerPicks: SpeakerPick[] = [
	{
		slug: "evelyn-osman",
		did: "did:plc:lrphxvv25aibthe7xoc2eeyy",
		role: "Director, Northsky Social Cooperative",
		track: "build",
	},
	{
		slug: "robin-berjon",
		did: "did:plc:izttpdp3l6vss5crelt5kcux",
		role: "Political technologist",
		track: "govern",
	},
	{
		slug: "erin-kissane",
		did: "did:plc:qrt5rykojeg5sbsajbu4zdke",
		role: "Writer and researcher, wreckage/salvage",
		track: "inform",
	},
	{
		slug: "gordon-brander",
		did: "did:plc:dflgxbqvn3f7udrfgfx222eu",
		role: "Author, Squishy Computer",
		track: "build",
	},
	{
		slug: "paul-frazee",
		did: "did:plc:ragtjsm2j2vknwkz3zp4oxrd",
		role: "CTO, Bluesky",
		track: "build",
	},
	{
		slug: "juliet-shen",
		did: "did:plc:5ekiam2ybpgrbmpbhylb7ama",
		role: "Product, ROOST",
		track: "govern",
		name: "Juliet Shen",
		bio: "Product @ ROOST, open source software for stopping abuse.",
	},
];
