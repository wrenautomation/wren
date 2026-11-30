/**
 * Username probes (WA-1471, designs/2026-11-30-username-probe.md): one row per username checked
 * on the frozen site list, with every site's whole result. Findings come from it; it is the record.
 */
import { profiles } from "@wren/core/profiles-schema";
import { oneOf } from "@wren/db/columns";
import {
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { creatorPeople } from "./creators-schema.js";

/** `probe`: asked by a person or the agent; `canary`: the daily check of the sites */
export const USERNAME_PROBE_KINDS = ["probe", "canary"] as const;
export type UsernameProbeKind = (typeof USERNAME_PROBE_KINDS)[number];
export const USERNAME_PROBE_STATES = ["running", "done", "failed"] as const;
export type UsernameProbeState = (typeof USERNAME_PROBE_STATES)[number];

/** One site's answer, as the box server gives it; `unchecked`: the site failed its last canary. */
export interface UsernameSiteResult {
  status: "claimed" | "available" | "unknown" | "illegal" | "unchecked";
  url: string | null;
  http_status: number | string | null;
  rank: number | null;
  /** the profile fields Maigret read off the page: fullname, bio, links, ids */
  ids: Record<string, unknown> | null;
  query_time: number | null;
  error: { type: string; desc: string } | null;
  tags: string[];
  /** which exit gave this answer; absent = `direct` (rows before WA-1477) */
  exit?: UsernameExit;
  /** both exits' whole answers, when the site was checked again through `residential` */
  exits?: { direct: UsernameSiteResult; residential?: UsernameSiteResult };
  /** a recheck was due but not sent: the daily cap, or the recheck failed */
  recheck?: string;
}

/** `direct`: the box's own IP; `residential`: the DataImpulse proxy (Decision 3, WA-1477) */
export type UsernameExit = "direct" | "residential";

/** Maigret's `self_check` issues for one site on one exit, read as one verdict. */
export interface UsernameExitVerdict {
  /** `refused`: the exit was turned away; `broken`: the site's check reads the page wrong */
  verdict: "ok" | "refused" | "broken";
  issues: string[];
  recommendations: string[];
}

/** One site in a canary row: the box IP's verdict; `residential`: the same check through the proxy. */
export interface UsernameCanaryVerdict extends UsernameExitVerdict {
  residential?: UsernameExitVerdict | { verdict: "unchecked"; why: string };
}

export const usernameProbes = pgTable(
  "username_probes",
  {
    id: serial("id").notNull(),
    kind: varchar("kind", { length: 8, enum: USERNAME_PROBE_KINDS }).notNull().default("probe"),
    /** as asked */
    username: varchar("username", { length: 200 }).notNull(),
    /** the caller's reason; a canary's is the site it checks */
    why: text("why").notNull(),
    /** the agent's id or the person's email */
    by: varchar("by", { length: 320 }).notNull(),
    profileId: integer("profile_id"),
    personId: integer("person_id"),
    /** the Maigret release on the box, and the site list's hash: a result reads against both */
    maigret: varchar("maigret", { length: 16 }),
    sitesHash: varchar("sites_hash", { length: 64 }).notNull(),
    state: varchar("state", { length: 8, enum: USERNAME_PROBE_STATES })
      .notNull()
      .default("running"),
    seconds: real("seconds"),
    /** site checks sent through the residential exit, counted before each send (a self-check: 2 a
     * site); the daily cap sums it */
    residentialChecks: integer("residential_checks").notNull().default(0),
    /** every site's result, claimed or not, keyed by Maigret's site name; a canary's verdicts */
    results: jsonb("results").$type<Record<string, UsernameSiteResult | UsernameCanaryVerdict>>(),
    /** what the link-in-bio reader found per known account, keyed `platform:handle` */
    links: jsonb("links").$type<Record<string, unknown>>(),
    error: text("error"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.id], name: "pk_username_probes" }),
    index("ix_username_probes_username_at").on(t.username, t.at),
    index("ix_username_probes_kind_at").on(t.kind, t.at),
    index("ix_username_probes_profile_id").on(t.profileId),
    index("ix_username_probes_person_id").on(t.personId),
    oneOf("ck_username_probes_kind", t.kind, USERNAME_PROBE_KINDS),
    oneOf("ck_username_probes_state", t.state, USERNAME_PROBE_STATES),
    foreignKey({
      columns: [t.profileId],
      foreignColumns: [profiles.id],
      name: "fk_username_probes_profile_id_profiles",
    }).onDelete("set null"),
    foreignKey({
      columns: [t.personId],
      foreignColumns: [creatorPeople.id],
      name: "fk_username_probes_person_id_creator_people",
    }).onDelete("set null"),
  ],
);
export type UsernameProbe = typeof usernameProbes.$inferSelect;
