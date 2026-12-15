import { defineCollection } from "astro:content";
import { file } from "astro/loaders";
import { z } from "astro/zod";
import { parse } from "yaml";

// The speaker roster. The file's order is the order the homepage and
// /speakers show speakers in, but collections come back sorted by id, so the
// parser records each entry's position as `order`.
const speakerPicks = defineCollection({
	loader: file("src/data/speaker-picks.yaml", {
		parser: (text) =>
			parse(text).map((entry: Record<string, unknown>, order: number) => ({
				...entry,
				order,
			})),
	}),
	schema: z.object({
		slug: z.string(),
		did: z.string().startsWith("did:"),
		submission: z.string().optional(),
		role: z.string(),
		track: z.enum(["build", "create", "inform", "govern"]),
		name: z.string().optional(),
		bio: z.string().optional(),
		order: z.number(),
	}),
});

export const collections = { speakerPicks };
