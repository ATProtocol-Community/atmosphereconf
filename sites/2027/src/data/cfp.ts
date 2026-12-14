// Call for presentations facts shared by the CFP page sections.
export interface CfpRound {
	name: string;
	dates: string;
	reply: string;
	opens: Date;
	closes: Date;
	/** Shown under "Submissions close", in `deadlineZone`. */
	closesLabel: string;
	/** End of the day submitters hear back by (matches `reply`). */
	replyBy: Date;
}

const timeZone = "Europe/Amsterdam";
// Deadlines are 23:59 Anywhere on Earth (UTC−12), same as Pretalx. The IANA
// name has the sign flipped: Etc/GMT+12 is UTC−12.
const deadlineZone = "Etc/GMT+12";

const rounds: CfpRound[] = [
	{
		name: "Round 1",
		dates: "15 Oct — 30 Nov 2026",
		reply: "You’ll hear from us by 18 December.",
		opens: new Date("2026-10-15T00:00:00+02:00"),
		closes: new Date("2026-11-30T23:59:00-12:00"),
		closesLabel: "2026-11-30 23:59",
		replyBy: new Date("2026-12-18T23:59:00+01:00"),
	},
	{
		name: "Round 2",
		dates: "11 Jan — 14 Feb 2027",
		reply: "You’ll hear from us by 5 March.\nRound 2 has fewer slots.",
		opens: new Date("2027-01-11T00:00:00+01:00"),
		closes: new Date("2027-02-14T23:59:00-12:00"),
		closesLabel: "2027-02-14 23:59",
		replyBy: new Date("2027-03-05T23:59:00+01:00"),
	},
];

export const cfp = {
	submissionUrl: "https://cfp.atmosphereconf.org/atmoco2027/cfp",
	contactEmail: "speakers@atmosphereconf.org",
	// 2027 has no Code of Conduct page yet, so point at last year's.
	codeOfConductUrl: "https://2026.atmosphereconf.org/faqs#code-of-conduct",
	timeZone,
	deadlineZone,
	rounds,
};

/**
 * Where the CFP stands right now. The site renders per request, so the page
 * switches between "open" and "between rounds" on its own at each round's
 * opening and closing time, without a deploy.
 */
export type CfpPhase =
	| { status: "open"; round: CfpRound }
	| { status: "between"; previous?: CfpRound; next: CfpRound }
	| { status: "closed"; previous: CfpRound };

export function cfpPhase(now = new Date()): CfpPhase {
	const round = rounds.find((r) => now >= r.opens && now <= r.closes);
	if (round) return { status: "open", round };
	const next = rounds.find((r) => now < r.opens);
	const previous = rounds.filter((r) => now > r.closes).at(-1);
	if (next) return { status: "between", previous, next };
	// Past the last round's close: `previous` is always the final round here.
	return { status: "closed", previous: previous ?? rounds[rounds.length - 1] };
}

/**
 * "11 January" or, with `year`, "11 January 2027". Conference time zone by
 * default; pass `zone: deadlineZone` for a deadline so it shows the AoE date.
 */
export function formatDay(
	date: Date,
	{ year = false, zone = timeZone } = {},
): string {
	return new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "long",
		...(year && { year: "numeric" }),
		timeZone: zone,
	}).format(date);
}

/** "Anywhere on Earth (UTC−12), that’s 15 February, 12:59 in Amsterdam." */
export function deadlineNote(date: Date): string {
	const local = new Intl.DateTimeFormat("en-GB", {
		hour: "2-digit",
		minute: "2-digit",
		timeZone,
	}).format(date);
	return `Anywhere on Earth (UTC−12), that’s ${formatDay(date)}, ${local} in Amsterdam.`;
}

/** "2027-01-11" in the conference time zone (same style as `closesLabel`). */
export function isoDay(date: Date): string {
	return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(date);
}

/**
 * "Submitted to round 1? You’ll hear from us by 18 December." while that date
 * is still ahead, so the note disappears once the replies are out.
 */
export function replyNote(
	round: CfpRound,
	now = new Date(),
): string | undefined {
	if (now > round.replyBy) return undefined;
	return `Submitted to ${round.name.toLowerCase()}? ${round.reply.split("\n")[0]}`;
}

/**
 * "1 month, 3 weeks from now" style countdown, coarse on purpose: the page is
 * rendered per request, so a day-level number would look wrong by evening.
 * Pass `todayLabel` when counting down to something other than a close.
 */
export function timeUntil(
	target: Date,
	now = new Date(),
	todayLabel = "Closes today.",
): string {
	if (target < now) return "Submissions have closed.";
	// Calendar days in the conference time zone, so "today" means the same
	// date in Amsterdam, not "less than 24 hours away".
	const days =
		(Date.parse(isoDay(target)) - Date.parse(isoDay(now))) / 86_400_000;
	if (days < 0) return "Submissions have closed.";
	if (days === 0) return todayLabel;
	if (days < 7) return `${plural(days, "day")} to go.`;
	const months = Math.floor(days / 30);
	const weeks = Math.floor((days % 30) / 7);
	const parts = [];
	if (months) parts.push(plural(months, "month"));
	if (weeks) parts.push(plural(weeks, "week"));
	return `${parts.join(", ")} to go.`;
}

function plural(count: number, unit: string) {
	return `${count} ${unit}${count === 1 ? "" : "s"}`;
}
