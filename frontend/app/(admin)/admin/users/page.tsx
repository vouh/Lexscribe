"use client";

import { FormEvent, useMemo, useState } from "react";
import { CheckCircle, Copy, Search, ShieldCheck, UserCog, UserPlus, XCircle } from "lucide-react";
import { PageHeader, Card, CardTitle, Button, EmptyState } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import {
  ROLE_LABELS,
  adminApi,
  type AssignableRole,
  type ManagedUser,
} from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ApiError } from "@/lib/api/client";
import { publicApi } from "@/lib/api/public";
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

type Tab = "all" | "pending" | "active" | "suspended";

/** Admins and super admins can create/assign any operational role including admin (WAP-style). */
const ASSIGNABLE: AssignableRole[] = ["admin", "transcriber", "proofreader", "certifier", "client"];

function assignableFor(_superAdmin: boolean): AssignableRole[] {
  return ASSIGNABLE;
}

function statusTone(status: string) {
  if (status === "pending") return "bg-amber/15 text-amber border-amber/30";
  if (status === "suspended") return "bg-error/10 text-error border-error/30";
  return "bg-emerald/15 text-emerald border-emerald/30";
}

export default function AdminUsersPage() {
  const { data, error, loading, reload } = useResource(() => adminApi.users());
  const session = useResource(() => publicApi.session());
  const superAdmin = session.data?.super_admin ?? false;
  const roles = assignableFor(superAdmin);

  const [tab, setTab] = useState<Tab>("pending");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<ManagedUser | null>(null);
  const [creating, setCreating] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const list = data ?? [];
    return list.filter((u) => {
      if (tab === "pending" && u.status !== "pending") return false;
      if (tab === "active" && u.status !== "active") return false;
      if (tab === "suspended" && u.status !== "suspended") return false;
      if (!q.trim()) return true;
      const hay = `${u.full_name} ${u.email} ${u.username} ${u.role}`.toLowerCase();
      return hay.includes(q.trim().toLowerCase());
    });
  }, [data, tab, q]);

  const pendingCount = (data ?? []).filter((u) => u.status === "pending").length;

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await action();
      setMsg(ok);
      setSelected(null);
      setCreating(false);
      reload();
    } catch (e) {
      setErr(actionError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Admin Dashboard"
        title="Users & Roles"
        description="Create accounts, approve pending signups, and change roles — same flow as WAP."
        action={
          <Button onClick={() => { setCreating(true); setSelected(null); setErr(null); }}>
            <UserPlus className="size-4" />
            New account
          </Button>
        }
      />

      {(msg || err || inviteUrl) && (
        <div className="mb-4 space-y-2">
          {msg && <p className="text-sm text-emerald">{msg}</p>}
          {err && <InlineError message={err} />}
          {inviteUrl && (
            <div className="rounded-card border border-line bg-cream/50 p-4">
              <p className="text-sm font-semibold text-navy">Share this setup link</p>
              <p className="mt-1 text-xs text-muted">
                They open it, set their password, then sign in. Copy and send it securely (also emailed when Resend is configured).
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="flex-1 truncate rounded-lg border border-line bg-surface px-3 py-2 text-xs text-navy">
                  {inviteUrl}
                </code>
                <Button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(inviteUrl);
                    setMsg("Invite link copied.");
                  }}
                >
                  <Copy className="size-4" />
                  Copy link
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <Card>
        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["pending", `Pending${pendingCount ? ` (${pendingCount})` : ""}`],
                ["all", "All"],
                ["active", "Active"],
                ["suspended", "Suspended"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "rounded-pill px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.08em]",
                  tab === key ? "bg-navy text-on-navy" : "bg-cream text-muted hover:text-navy",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="relative block w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email, username…"
              className="w-full rounded-pill border border-line bg-surface py-2 pr-3 pl-9 text-sm text-navy placeholder:text-muted focus:border-navy focus:outline-none"
            />
          </label>
        </div>

        {loading && !data ? (
          <LoadingCard rows={5} />
        ) : error || !data ? (
          <ErrorCard error={error} onRetry={reload} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={UserCog}
            title={tab === "pending" ? "No pending accounts" : "No accounts found"}
            description={
              tab === "pending"
                ? "Self-registered users appear here until you approve or reject them."
                : "Try another tab or search."
            }
          />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-skeleton text-navy">
                <tr>
                  {["Name", "Username", "Email", "Role", "Status", ""].map((h) => (
                    <th key={h || "act"} className="px-5 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => (
                  <tr key={u.id} className="border-t border-line/60">
                    <td className="px-5 py-3 font-medium text-navy">{u.full_name}</td>
                    <td className="px-5 py-3 text-muted">@{u.username}</td>
                    <td className="px-5 py-3 text-muted">{u.email}</td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1 rounded-pill border border-line px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-navy">
                        <ShieldCheck className="size-3" />
                        {ROLE_LABELS[u.role] ?? u.role}
                      </span>
                    </td>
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
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setSelected(u);
                          setCreating(false);
                          setErr(null);
                        }}
                      >
                        Manage
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selected && (
        <AccountModal
          user={selected}
          roles={roles}
          busy={busy}
          onClose={() => setSelected(null)}
          onApprove={(role) =>
            void run(() => adminApi.approveUser(selected.id, role), `Approved @${selected.username} as ${ROLE_LABELS[role]}.`)
          }
          onReject={() =>
            void run(() => adminApi.rejectUser(selected.id), `Rejected and removed @${selected.username}.`)
          }
          onSaveRole={(role) =>
            void run(() => adminApi.updateUser(selected.id, { role }), `Role updated to ${ROLE_LABELS[role]}.`)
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
                setInviteUrl(res.invite_url);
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

      {creating && (
        <CreateAccountModal
          roles={roles}
          busy={busy}
          onClose={() => setCreating(false)}
          onCreate={(body) =>
            void (async () => {
              setBusy(true);
              setErr(null);
              setMsg(null);
              try {
                const created = await adminApi.createUser(body);
                setInviteUrl(created.invite_url ?? null);
                setMsg(`Created @${created.username} as ${ROLE_LABELS[created.role]}.`);
                setCreating(false);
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
  onClose: () => void;
  onApprove: (role: string) => void;
  onReject: () => void;
  onSaveRole: (role: string) => void;
  onSuspend: () => void;
  onActivate: () => void;
  onResendInvite: () => void;
}) {
  const [role, setRole] = useState(
    roles.includes(user.role as AssignableRole) ? user.role : roles[0],
  );
  const pending = user.status === "pending";
  const locked = user.role === "super_admin";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-card border border-line bg-surface shadow-pop">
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
              <p className="mt-1 font-medium text-navy">{ROLE_LABELS[user.role] ?? user.role}</p>
            </div>
          </div>

          {!locked && (
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                {pending ? "Approve as" : "Change role"}
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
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
              <Button disabled={busy || role === user.role} onClick={() => onSaveRole(role)}>
                Save role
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

          {locked && (
            <p className="text-xs text-muted">Protected super admin — role and status cannot be changed here.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function CreateAccountModal({
  roles,
  busy,
  onClose,
  onCreate,
}: {
  roles: AssignableRole[];
  busy: boolean;
  onClose: () => void;
  onCreate: (body: {
    email: string;
    full_name: string;
    username: string;
    role: string;
    temporary_password?: string;
    send_invite: boolean;
  }) => void;
}) {
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<string>(roles.includes("admin") ? "admin" : (roles[0] ?? "client"));
  const [sendInvite, setSendInvite] = useState(true);
  const [password, setPassword] = useState("");
  const [localErr, setLocalErr] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || !username.trim() || !email.trim()) {
      setLocalErr("Name, username and email are required.");
      return;
    }
    if (!sendInvite && password.length < 8) {
      setLocalErr("Provide a temporary password, or keep “Send invite link” on.");
      return;
    }
    setLocalErr(null);
    onCreate({
      email: email.trim(),
      full_name: fullName.trim(),
      username: username.trim(),
      role,
      send_invite: sendInvite,
      temporary_password: sendInvite ? undefined : password,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={submit}
        className="w-full max-w-lg rounded-card border border-line bg-surface p-6 shadow-pop"
      >
        <div className="mb-5 flex items-start justify-between">
          <div>
            <CardTitle>New account</CardTitle>
            <p className="mt-1 text-xs text-muted">
              Create admin, worker or client accounts. Share the invite link so they set their own password.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-muted hover:text-navy" aria-label="Close">
            <XCircle className="size-5" />
          </button>
        </div>

        <div className="space-y-4">
          {(
            [
              ["Full name", fullName, setFullName, "Kelvin Kibiru", "text"],
              ["Username", username, setUsername, "Kibiru", "text"],
              ["Email", email, setEmail, "you@lexscribe.com", "email"],
            ] as const
          ).map(([label, value, set, ph, type]) => (
            <div key={label}>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</label>
              <input
                type={type}
                value={value}
                onChange={(e) => set(e.target.value)}
                placeholder={ph}
                className="mt-1.5 w-full rounded-lg border border-line bg-cream/40 px-3 py-2.5 text-sm text-navy focus:border-navy focus:outline-none"
              />
            </div>
          ))}
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-line bg-cream/40 px-3 py-2.5 text-sm text-navy focus:border-navy focus:outline-none"
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-start gap-3 rounded-lg border border-line bg-cream/30 px-3 py-3 text-sm text-navy">
            <input
              type="checkbox"
              checked={sendInvite}
              onChange={(e) => setSendInvite(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <span className="font-semibold">Send invite link</span>
              <span className="mt-0.5 block text-xs text-muted">
                Recommended. They get a link to set their password; you can copy it to share.
              </span>
            </span>
          </label>
          {!sendInvite && (
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                Temporary password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="mt-1.5 w-full rounded-lg border border-line bg-cream/40 px-3 py-2.5 text-sm text-navy focus:border-navy focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-muted">Share securely — they must change it on first sign-in.</p>
            </div>
          )}
        </div>

        {localErr && <p className="mt-3 text-sm text-error">{localErr}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            Create account
          </Button>
        </div>
      </form>
    </div>
  );
}
