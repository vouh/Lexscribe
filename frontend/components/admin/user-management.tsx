"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CheckCircle, Copy, Plus, ShieldCheck, XCircle } from "lucide-react";
import { Card, Button } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import {
  ROLE_LABELS,
  adminApi,
  type AssignableRole,
  type ManagedUser,
} from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ApiError } from "@/lib/api/client";
import { AddAccount } from "@/components/admin/add-account";
import { ghostPill, solidPill } from "@/components/admin/roles-view";
import { useCan, useSession } from "@/lib/auth/access";
import { cn } from "@/lib/utils";

function actionError(e: unknown): string {
  if (e instanceof ApiError) {
    try {
      const body = JSON.parse(e.message) as { detail?: unknown };
      if (typeof body.detail === "string") return body.detail;
    } catch {
      /* not JSON */
    }
    return `Request failed (${e.status})`;
  }
  return e instanceof Error ? e.message : "Action failed.";
}

const filterClass = "max-w-52 rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy";
const STATUSES = [["pending", "Pending"], ["all", "All"], ["active", "Active"], ["suspended", "Suspended"]] as const;

/** The chosen status is kept in the address as ?status=, so the buttons can sit in the page's tabs row. */
function useStatus() {
  const wanted = useSearchParams().get("status");
  return STATUSES.find(([key]) => key === wanted)?.[0] ?? "pending";
}

export function AccountStatusFilter() {
  const pathname = usePathname();
  const status = useStatus();
  return (
    <nav aria-label="Account status" className="flex max-w-full flex-wrap gap-1 rounded-btn border border-line bg-surface p-1">
      {STATUSES.map(([key, label]) => (
        <Link key={key} href={`${pathname}?tab=users&status=${key}`} aria-current={key === status ? "page" : undefined}
          className={cn("grow rounded-[7px] px-4 py-2.5 text-center text-sm font-semibold", key === status ? "bg-amber text-on-accent" : "text-navy hover:bg-cream")}>{label}</Link>
      ))}
    </nav>
  );
}

/** Admins and super admins can create/assign any operational role including admin (WAP-style). */
const ASSIGNABLE: AssignableRole[] = ["admin", "transcriber", "proofreader", "client"];

function assignableFor(superAdmin: boolean): AssignableRole[] {
  return superAdmin ? [...ASSIGNABLE, "super_admin"] : ASSIGNABLE;
}

function statusTone(status: string) {
  if (status === "pending") return "bg-amber/15 text-amber border-amber/30";
  if (status === "suspended") return "bg-error/10 text-error border-error/30";
  return "bg-emerald/15 text-emerald border-emerald/30";
}

function isWorkerRole(role: string) {
  return ["transcriber", "proofreader", "certifier"].includes(role);
}

/** Someone who signed up as an expert has no working role until an admin approves them. */
function roleLabel(user: ManagedUser) {
  return user.status === "pending" && isWorkerRole(user.role) ? "Expert" : ROLE_LABELS[user.role] ?? user.role;
}

function defaultTaskSkills(role: string) {
  if (role === "transcriber") return ["transcription"];
  if (role === "proofreader") return ["proofreading"];
  return [];
}

function sameSkills(a: string[], b: string[]) {
  return [...a].sort().join(",") === [...b].sort().join(",");
}

function TaskRoleChecks({ skills, onChange }: { skills: string[]; onChange: (skills: string[]) => void }) {
  const options = [
    ["transcription", "Transcription"],
    ["proofreading", "Proofreading"],
  ] as const;
  return (
    <fieldset className="rounded-lg border border-line bg-cream/20 px-3 py-3">
      <legend className="px-1 text-[10px] font-semibold uppercase tracking-wider text-muted">Eligible task roles</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {options.map(([value, label]) => (
          <label key={value} className="flex items-center gap-2 text-sm text-navy">
            <input
              type="checkbox"
              checked={skills.includes(value)}
              onChange={(event) => onChange(event.target.checked ? [...skills, value] : skills.filter((skill) => skill !== value))}
            />
            {label}
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">A worker can hold both roles. The same person cannot proofread their own transcript.</p>
    </fieldset>
  );
}

export function UserManagement() {
  const { data, error, loading, reload } = useResource(() => adminApi.users());
  const superAdmin = useSession()?.super_admin ?? false;
  const canEdit = useCan()("users.edit");
  const roles = assignableFor(superAdmin);

  const status = useStatus();
  const pathname = usePathname();
  const [selected, setSelected] = useState<ManagedUser | null>(null);
  /** What the new person needs from the admin: a setup link or a temporary password. */
  const [share, setShare] = useState<{ value: string; password: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [permissionFilter, setPermissionFilter] = useState("");
  const rolesOf = (u: ManagedUser) => (u.access_roles?.length ? u.access_roles : u.role === "admin" ? [] : [roleLabel(u)]);
  const options = (pick: (u: ManagedUser) => string[]) => [...new Set((data ?? []).flatMap(pick))].sort((a, b) => a.localeCompare(b));
  const needle = search.trim().toLowerCase();
  const shown = (data ?? []).filter((u) => (status === "all" || u.status === status)
    && (!needle || [u.full_name, u.username, u.email, ...rolesOf(u)].some((value) => value.toLowerCase().includes(needle)))
    && (!roleFilter || rolesOf(u).includes(roleFilter))
    && (!permissionFilter || !!u.permissions?.includes(permissionFilter)));

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await action();
      setMsg(ok);
      setSelected(null);
      reload();
    } catch (e) {
      setErr(actionError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {(msg || err || share) && (
        <div className="mb-4 space-y-2">
          {msg && <p className="text-sm text-emerald">{msg}</p>}
          {err && <InlineError message={err} />}
          {share && (
            <div className="rounded-card border border-line bg-cream/50 p-4">
              <p className="text-sm font-semibold text-navy">{share.password ? "Give them this temporary password" : "Share this setup link"}</p>
              <p className="mt-1 text-xs text-muted">
                {share.password ? "It won't be shown again. They sign in with their email and this password, then choose their own."
                  : "They open it, set their password, then sign in. Copy and send it securely (also emailed when Resend is configured)."}
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="flex-1 truncate rounded-lg border border-line bg-surface px-3 py-2 text-xs text-navy">
                  {share.value}
                </code>
                <Button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(share.value);
                    setMsg(share.password ? "Temporary password copied." : "Invite link copied.");
                  }}
                >
                  <Copy className="size-4" />
                  {share.password ? "Copy password" : "Copy link"}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input type="search" aria-label="Search accounts" placeholder="Search name, email or role" value={search} onChange={(e) => setSearch(e.target.value)} className={"min-w-52 flex-1 rounded-full border border-line bg-surface px-5 py-2.5 text-sm text-navy"} />
        <select aria-label="Role" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={filterClass}>
          <option value="">All roles</option>{options(rolesOf).map((name) => <option key={name}>{name}</option>)}
        </select>
        <select aria-label="Allowed permission" value={permissionFilter} onChange={(e) => setPermissionFilter(e.target.value)} className={filterClass}>
          <option value="">All permissions</option>{options((u) => u.permissions ?? []).map((id) => <option key={id} value={id}>{id.replace(".", " · ")}</option>)}
        </select>
        <button type="button" onClick={reload} disabled={loading} className={ghostPill}>{loading ? "Refreshing…" : "Refresh"}</button>
        {canEdit && <button type="button" onClick={() => { setAdding(true); setMsg(null); setErr(null); setShare(null); }} className={solidPill}><Plus className="size-4" aria-hidden />Add new account</button>}
      </div>
      {adding && <AddAccount onClose={() => setAdding(false)} onCreated={(message, made) => {
        const value = made.password ?? made.inviteUrl;
        setAdding(false); setMsg(message); setShare(value ? { value, password: !!made.password } : null); reload();
      }} />}

      {loading && !data ? (
        <LoadingCard rows={5} />
      ) : error || !data ? (
        <ErrorCard error={error} onRetry={reload} />
        ) : shown.length === 0 ? (
        <p role="status" className="py-6 text-sm text-muted">No accounts found.</p>
      ) : (
        <Card>
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-skeleton text-navy">
                <tr>
                  {["Name", "Username", "Email", "Role", "Access", "Status", ""].map((h) => (
                    <th key={h || "act"} className="px-5 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => (
                  <tr key={u.id} className="border-t border-line/60">
                    <td className="px-5 py-3 font-medium text-navy">
                      <span className="flex items-center gap-2">
                        {!u.has_access && u.status === "active" && (superAdmin
                          ? <Link href={`${pathname}?tab=roles&account=${u.id}`} title="No role yet: they can't use the dashboard. Click to assign one in Roles." aria-label={`${u.full_name} has no role. Assign one in Roles.`}
                              className="grid size-5 shrink-0 place-items-center rounded-full bg-error text-xs leading-none font-bold text-white hover:opacity-85">!</Link>
                          : <span title="No role yet: they can't use the dashboard." className="grid size-5 shrink-0 place-items-center rounded-full bg-error text-xs leading-none font-bold text-white">!</span>)}
                        {u.full_name}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-muted">@{u.username}</td>
                    <td className="px-5 py-3 text-muted">{u.email}</td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1 rounded-pill border border-line px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-navy">
                        <ShieldCheck className="size-3" />
                        {rolesOf(u).join(", ") || "No roles"}
                      </span>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap text-muted">{u.role === "super_admin" ? "All permissions" : u.role !== "admin" ? "—" : u.permissions?.length ? `${u.permissions.length} permission${u.permissions.length === 1 ? "" : "s"}` : "None"}</td>
                    <td className="px-5 py-3">
                      <span
                        className={cn(
                          "inline-flex rounded-pill border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                          statusTone(u.status),
                        )}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {superAdmin && u.role === "admin" && u.status === "active" && <Link href={`${pathname}?tab=roles&account=${u.id}`} className="mr-2 text-xs font-semibold text-violet hover:underline">Change role</Link>}
                      {canEdit && (superAdmin || u.role !== "admin") && <Button
                        variant="ghost"
                        onClick={() => {
                          setSelected(u);
                          setErr(null);
                        }}
                      >
                        Manage
                      </Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {selected && (
          <AccountModal
          key={selected.id}
          user={selected}
          roles={roles}
          busy={busy}
          error={err}
          onClose={() => { if (!busy) setSelected(null); }}
          onApprove={(role) =>
            void run(() => adminApi.approveUser(selected.id, role), `Approved @${selected.username} as ${ROLE_LABELS[role]}.`)
          }
          onReject={() =>
            void run(() => adminApi.rejectUser(selected.id), `Rejected and removed @${selected.username}.`)
          }
          onSaveRole={(role, skills, aiEnabled) =>
            void run(
              () => adminApi.updateUser(selected.id, { role, skills: ["transcriber", "proofreader", "certifier"].includes(role) ? skills : undefined, ai_enabled: ["transcriber", "proofreader", "certifier"].includes(role) ? aiEnabled : undefined }),
              `Account task roles updated.`,
            )
          }
          onSuspend={() =>
            void run(
              () => adminApi.updateUser(selected.id, { status: "suspended" }),
              `Suspended @${selected.username}.`,
            )
          }
          onActivate={() =>
            void run(
              () => adminApi.updateUser(selected.id, { status: "active" }),
              `Reactivated @${selected.username}.`,
            )
          }
          onResendInvite={() =>
            void (async () => {
              setBusy(true);
              setErr(null);
              try {
                const res = await adminApi.resendInvite(selected.id);
                setShare(res.invite_url ? { value: res.invite_url, password: false } : null);
                setMsg(`Fresh invite ready for ${res.sent_to}.`);
                setSelected(null);
                reload();
              } catch (e) {
                setErr(actionError(e));
              } finally {
                setBusy(false);
              }
            })()
          }
        />
      )}

    </>
  );
}

function AccountModal({
  user,
  roles,
  busy,
  error,
  onClose,
  onApprove,
  onReject,
  onSaveRole,
  onSuspend,
  onActivate,
  onResendInvite,
}: {
  user: ManagedUser;
  roles: AssignableRole[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onApprove: (role: string) => void;
  onReject: () => void;
  onSaveRole: (role: string, skills: string[], aiEnabled: boolean) => void;
  onSuspend: () => void;
  onActivate: () => void;
  onResendInvite: () => void;
}) {
  const [role, setRole] = useState(
    roles.includes(user.role as AssignableRole) ? user.role : isWorkerRole(user.role) ? "transcriber" : "client",
  );
  const [skills, setSkills] = useState<string[]>(user.skills?.length ? user.skills : defaultTaskSkills(user.role));
  const [aiEnabled, setAiEnabled] = useState(user.ai_enabled);
  const pending = user.status === "pending";
  const locked = user.role === "super_admin";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-card border border-line bg-surface shadow-pop">
        <div className="flex items-start justify-between border-b border-line px-6 py-4">
          <div>
            <p className="font-display text-xl text-navy">{user.full_name}</p>
            <p className="text-xs text-muted">
              @{user.username} · {user.email}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-muted hover:text-navy" aria-label="Close">
            <XCircle className="size-5" />
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Status</p>
              <p className="mt-1 font-medium text-navy">{user.status}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Current role</p>
              <p className="mt-1 font-medium text-navy">{roleLabel(user)}</p>
            </div>
          </div>

          {!locked && (
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                {pending ? "Approve as" : "Change role"}
              </label>
              <select
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  setRole(nextRole);
                  if (isWorkerRole(nextRole)) setSkills((current) => [...new Set([...current, ...defaultTaskSkills(nextRole)])]);
                }}
                className="mt-2 w-full rounded-lg border border-line bg-cream/40 px-3 py-2.5 text-sm text-navy focus:border-navy focus:outline-none"
              >
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          )}

          {role === "admin" && user.role !== "admin" && (
            <p className="text-xs text-muted">They can open the admin dashboard once a super admin gives them a role in Roles & access.</p>
          )}

          {!pending && !locked && isWorkerRole(role) && (
            <>
              <TaskRoleChecks skills={skills} onChange={setSkills} />
              <label className="flex items-start gap-2 rounded-lg border border-line px-3 py-3 text-sm text-navy">
                <input type="checkbox" checked={aiEnabled} onChange={(e) => setAiEnabled(e.target.checked)} />
                <span><strong>Allow AI transcription for this worker</strong><span className="mt-0.5 block text-xs text-muted">The global switch and task authorization must also be on.</span></span>
              </label>
            </>
          )}

          {pending && !locked && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => onApprove(role)}>
                <CheckCircle className="size-4" />
                Approve
              </Button>
              <Button variant="ghost" disabled={busy} onClick={onReject}>
                Reject & delete
              </Button>
            </div>
          )}

          {!pending && !locked && (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy || (role === user.role && (!isWorkerRole(role) || sameSkills(skills, user.skills ?? [])) && (!isWorkerRole(role) || aiEnabled === user.ai_enabled))}
                onClick={() => onSaveRole(role, skills, aiEnabled)}
              >
                Save account settings
              </Button>
              {user.status === "active" ? (
                <Button variant="ghost" disabled={busy} onClick={onSuspend}>
                  Suspend
                </Button>
              ) : user.status === "suspended" ? (
                <Button variant="ghost" disabled={busy} onClick={onActivate}>
                  Reactivate
                </Button>
              ) : null}
              {user.status === "active" && (
                <Button variant="ghost" disabled={busy} onClick={onResendInvite}>
                  Resend invite link
                </Button>
              )}
            </div>
          )}

          <InlineError message={error} />
          {locked && (
            <p className="text-xs text-muted">Protected super admin — role and status cannot be changed here.</p>
          )}
        </div>
      </div>
    </div>
  );
}
