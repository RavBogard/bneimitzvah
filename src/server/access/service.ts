import "server-only";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { createAuthStack } from "../auth/factory";
import { lockRoleGrant, lockStudent, lockStudentRelationship } from "../data/authority";
import { createVerifiedIdentityAccess } from "./identity";
import type { TenantHostLookup } from "../data/tenant-hosts";
import { lockVisibleStudentCandidates } from "../data/students";
import { tutorLinkPassesA1 } from "../data/learner-claims";
import type { StudentPage, StudentView } from "../data/students";
import { requireCookieMutation } from "../http/mutations";
import { AccessDenied } from "./errors";
import type { AccessDatabase, AccessRequest, AccessTransaction, ActiveMode, Actor, DeploymentScope, LockIntent, StudentActor } from "./types";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type StudentCapability = "read" | "set-reading" | "set-service-plan" | "practice-write" | "note-write" | "source-write" | "honors-read" | "honors-write" | "honoree-link-write" | "device-read" | "device-write";
type AdminCapability = "read-relationships" | "read-invites" | "manage-students" | "issue-invites" | "manage-invites" | "assign-tutor" | "manage-relationships" | "manage-defaults" | "read-defaults" | "read-guides";
/**
 * `fresh: true` is a sign-in from the last 15 minutes (identity.ts). Daniel, 2026-11-16 (A2): assigning an existing tutor to a
 * student and sending a new invitation (parent, student or tutor) need only a live admin session, on the web and through Claude;
 * every other authority write below and in accountsRules keeps the fresh sign-in.
 */
const adminRules: Record<AdminCapability, { fresh: boolean; intent: LockIntent }> = {
  "read-relationships": { fresh: false, intent: "read" },
  "read-invites": { fresh: false, intent: "read" },
  "manage-students": { fresh: false, intent: "authority-write" },
  // Invite and Send again: an invitation emailed to the person, who must accept from their own verified mailbox (A2).
  "issue-invites": { fresh: false, intent: "authority-write" },
  // Revoke and Copy link (which hands the admin a live link).
  "manage-invites": { fresh: true, intent: "authority-write" },
  // Assign an existing, live, verified tutor of this congregation to a student (A2).
  "assign-tutor": { fresh: false, intent: "authority-write" },
  // Remove a tutor from a student, family and student links, practice permission, Remove as a tutor, cantor, hand-over.
  "manage-relationships": { fresh: true, intent: "authority-write" },
  "manage-defaults": { fresh: false, intent: "authority-write" },
  // The congregation settings page reads what manage-defaults writes.
  "read-defaults": { fresh: false, intent: "read" },
  // Study-guide status and held drafts for the rabbi's web preview (S10: no web writes).
  "read-guides": { fresh: false, intent: "read" },
};

/**
 * Release 1.4 accounts (plan section 2b). Admins approve; so may a tutor an admin designated, which the accounts
 * service checks under its own share lock on top of this tutor actor. Only an admin manages approvers, with a fresh
 * session. None of these is a new mode: an approver is a tutor, a member is no mode at all.
 */
type AccountsCapability = "read-accounts" | "manage-accounts" | "manage-approvers" | "manage-tutors";
const accountsRules: Record<AccountsCapability, { fresh: boolean; intent: LockIntent; modes: readonly ("admin" | "tutor")[] }> = {
  "read-accounts": { fresh: false, intent: "read", modes: ["admin", "tutor"] },
  "manage-accounts": { fresh: false, intent: "authority-write", modes: ["admin", "tutor"] },
  "manage-approvers": { fresh: true, intent: "authority-write", modes: ["admin"] },
  // People with access (2026-11-03 spec): Make tutor grants authority without the person accepting, so it needs the
  // same fresh session as manage-invites.
  "manage-tutors": { fresh: true, intent: "authority-write", modes: ["admin"] },
};

const studentView = (row: StudentView): StudentView => Object.freeze({
  id: row.id, firstName: row.firstName, lastName: row.lastName, ceremonyDate: row.ceremonyDate, rehearsal1: row.rehearsal1, rehearsal2: row.rehearsal2, serviceSlot: row.serviceSlot, revision: row.revision,
});

export function createAccessService<Q extends PgQueryResultHKT>(input: {
  db: AccessDatabase<Q>;
  auth: Pick<ReturnType<typeof createAuthStack>, "api">;
  deployment: DeploymentScope;
  hosts?: TenantHostLookup;
}) {
  const withVerifiedIdentity = createVerifiedIdentityAccess(input);

  async function withActor<T>(request: AccessRequest, mode: ActiveMode, intent: LockIntent, fresh: boolean, action: (tx: AccessTransaction<Q>, actor: Actor) => Promise<T>) {
    // Base-mode services must not silently ignore a child-practice header and
    // grant a parent's overlapping staff role. Only practice consumes it.
    if (request.headers.has("X-Practice-Context")) throw new AccessDenied(403);
    return withVerifiedIdentity(request, { intent, fresh }, async (tx, identity) => {
      if (!["student", "parent", "tutor", "admin"].includes(mode)) throw new AccessDenied(403);
        if (!identity.membership) throw new AccessDenied(403);
        const grant = await lockRoleGrant(tx, identity.tenantId, identity.membership.id, mode, intent);
        if (!grant || grant.revokedAt) throw new AccessDenied(403);
        const actor: Actor = Object.freeze({
          tenantId: identity.tenantId, origin: identity.origin, userId: identity.userId, authSessionId: identity.authSessionId,
          membershipId: identity.membership.id, roleGrantId: grant.id, mode, authorityRevision: identity.membership.authorityRevision,
          authSessionExpiresAt: identity.sessionExpiresAt.getTime(), roleGrantRevision: grant.revision,
        });
        return action(tx, actor);
    });
  }

  async function withStudentCapability<T>(request: AccessRequest, selection: { mode: ActiveMode; studentId: string; capability: StudentCapability }, action: (tx: AccessTransaction<Q>, actor: StudentActor, student: StudentView) => Promise<T>) {
    if (!["read", "set-reading", "set-service-plan", "practice-write", "note-write", "source-write", "honors-read", "honors-write", "honoree-link-write", "device-read", "device-write"].includes(selection.capability)) throw new AccessDenied(403);
    // A child's device sign-in (2026-12-20): issuing a code may create the child's account, grant and identity, and removing a device ends a
    // session, so a device write takes the authority locks (tenant, user, session, membership, grant and student FOR UPDATE).
    const intent: LockIntent = selection.capability === "honoree-link-write" ? "honoree-link-write" : selection.capability === "device-write" ? "authority-write"
      : selection.capability === "read" || selection.capability === "honors-read" || selection.capability === "device-read" ? "read" : "data-write";
    return withActor(request, selection.mode, intent, false, async (tx, actor) => {
      if (!uuid.test(selection.studentId)) throw new AccessDenied(404);
      const student = await lockStudent(tx, actor.tenantId, selection.studentId, intent);
      if (!student || student.disabledAt) throw new AccessDenied(404);
      const relationship = await lockStudentRelationship(tx, actor.tenantId, student.id, actor.roleGrantId, actor.mode, intent);
      if (!relationship) throw new AccessDenied(404);
      // A1 (fix round, PR #153): a link a tutor's own claim made opens the student only while the claim passes canView; the rabbi's assignment always does.
      if (actor.mode === "tutor" && relationship.id && !await tutorLinkPassesA1(tx, actor.tenantId, actor.membershipId, relationship.id)) throw new AccessDenied(404);
      // First establish view access, then distinguish forbidden action from an
      // unavailable target. Foreign/missing/unrelated IDs share the same denial.
      if (selection.capability === "set-reading" && actor.mode !== "admin" && actor.mode !== "tutor") throw new AccessDenied(403);
      if (selection.capability === "honors-read" || selection.capability === "honors-write" || selection.capability === "honoree-link-write") {
        if (actor.mode !== "parent" && actor.mode !== "admin" && !(actor.mode === "student" && student.studentKind === "adult")) throw new AccessDenied(403);
        if (selection.capability !== "honors-read") requireCookieMutation(request, actor.origin);
      }
      if (selection.capability === "set-service-plan") {
        if (actor.mode !== "admin" && actor.mode !== "tutor") throw new AccessDenied(403);
        requireCookieMutation(request, actor.origin);
      }
      if ((selection.capability === "note-write" || selection.capability === "source-write")) {
        if (actor.mode !== "admin" && actor.mode !== "tutor") throw new AccessDenied(403);
        requireCookieMutation(request, actor.origin);
      }
      // A child's devices (2026-12-20): an admin, the child's linked parent and the child's assigned tutor (whose link passed A1 above) list,
      // issue and remove them; never the student, whose own device it is. Writes are same-origin cookie mutations.
      if (selection.capability === "device-read" || selection.capability === "device-write") {
        if (actor.mode !== "admin" && actor.mode !== "parent" && actor.mode !== "tutor") throw new AccessDenied(403);
        if (selection.capability === "device-write") requireCookieMutation(request, actor.origin);
      }
      if (selection.capability === "practice-write") {
        if (actor.mode !== "student") throw new AccessDenied(403);
        requireCookieMutation(request, actor.origin);
      }
      return action(tx, Object.freeze({ ...actor, studentId: student.id, relationshipId: relationship.id, relationshipRevision: relationship.revision }), studentView(student));
    });
  }

  async function withAdminCapability<T>(request: AccessRequest, selection: { mode: ActiveMode; capability: AdminCapability }, action: (tx: AccessTransaction<Q>, actor: Actor) => Promise<T>) {
    if (!Object.hasOwn(adminRules, selection.capability)) throw new AccessDenied(403);
    const rule = adminRules[selection.capability];
    return withActor(request, selection.mode, rule.intent, rule.fresh, async (tx, actor) => {
      if (actor.mode !== "admin") throw new AccessDenied(403);
      return action(tx, actor);
    });
  }

  async function withAccountsCapability<T>(request: AccessRequest, selection: { mode: ActiveMode; capability: AccountsCapability }, action: (tx: AccessTransaction<Q>, actor: Actor) => Promise<T>) {
    if (!Object.hasOwn(accountsRules, selection.capability)) throw new AccessDenied(403);
    const rule = accountsRules[selection.capability];
    if (!(rule.modes as readonly string[]).includes(selection.mode)) throw new AccessDenied(403);
    return withActor(request, selection.mode, rule.intent, rule.fresh, async (tx, actor) => {
      if (!(rule.modes as readonly string[]).includes(actor.mode)) throw new AccessDenied(403);
      return action(tx, actor);
    });
  }

  return Object.freeze({
    // Callback APIs are INTERNAL server composition, never transport handlers.
    // A trusted operation chooses its literal capability and callback; callers
    // supply only a mode selector/target, both checked against live authority.
    withStudentCapability,
    withAdminCapability,
    withAccountsCapability,
    withVerifiedIdentity,
    readStudent: (request: AccessRequest, selection: { mode: ActiveMode; studentId: string }) => withStudentCapability(request, { ...selection, capability: "read" }, async (_tx, _actor, student) => student),
    listStudents: (request: AccessRequest, selection: { mode: ActiveMode } & StudentPage) => withActor(request, selection.mode, "read", false, async (tx, actor) => {
      if ((selection.afterId !== undefined && !uuid.test(selection.afterId)) || (selection.limit !== undefined && (!Number.isInteger(selection.limit) || selection.limit < 1 || selection.limit > 100))) throw new AccessDenied(403);
      // Lock all candidate student rows in ID order before their relationships.
      // Recheck each live link after acquiring the student locks; a revoked link
      // disappears instead of surviving from an earlier candidate query.
      const candidates = await lockVisibleStudentCandidates(tx, actor, selection);
      const visible: (StudentView & { ownAdultHonors: boolean })[] = [];
      for (const student of candidates) {
        const link = await lockStudentRelationship(tx, actor.tenantId, student.id, actor.roleGrantId, actor.mode, "read");
        if (link && (actor.mode !== "tutor" || !link.id || await tutorLinkPassesA1(tx, actor.tenantId, actor.membershipId, link.id))) visible.push(Object.freeze({ ...studentView(student), ownAdultHonors: actor.mode === "student" && student.studentKind === "adult" }));
      }
      return visible;
    }),
  });
}
