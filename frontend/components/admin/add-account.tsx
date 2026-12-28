"use client";

import { useState, type FormEvent } from "react";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { inputClass } from "@/components/ui/data-table";
import { InlineError } from "@/components/ui/states";
import { ghostPill, PermissionChips, solidPill, SUPER } from "@/components/admin/roles-view";
import { accessApi } from "@/lib/api/access";
import { adminApi, ROLE_LABELS } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { useSession } from "@/lib/auth/access";

const OTHERS = ["transcriber", "proofreader", "client"];

/** Easy to read out: no letters or numbers that look alike. */
function newPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const picked = [...crypto.getRandomValues(new Uint8Array(12))].map((value) => letters[value % letters.length]).join("");
  return picked.match(/.{4}/g)!.join("-");
}

/** New accounts. Super admins can also add staff and choose their role and permissions here. */
export function AddAccount({ onClose, onCreated }: { onClose: () => void; onCreated: (message: string, share: { inviteUrl: string | null; password: string | null }) => void }) {
  const superAdmin = !!useSession()?.super_admin;
  const access = useResource(async () => superAdmin
    ? { roles: (await accessApi.roles()).filter((role) => !role.base_role_id), permissions: await accessApi.permissions() } : null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState(false);
  const [type, setType] = useState("");
  const [picked, setPicked] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const role = access.data?.roles.find((item) => item.id === type);
  const chosen = picked ?? role?.permission_ids ?? [];
  const customised = !!role && !role.is_read_only && picked !== null && [...picked].sort().join() !== [...role.permission_ids].sort().join();

  async function create(event: FormEvent) {
    event.preventDefault();
    if (role && !chosen.length) { setFailure("Pick at least one permission, or choose a role that has some."); return; }
    setBusy(true); setFailure(null);
    let account;
    try {
      account = await adminApi.createUser({ full_name: username.trim(), username: username.trim(), email, role: role ? "admin" : type, send_invite: invite, temporary_password: invite ? undefined : password.trim() });
    } catch (cause) { setFailure(errorMessage(cause)); setBusy(false); return; }
    let message = `Account created for ${username.trim()}.${invite ? "" : " They choose their own password when they first sign in."}`;
    if (role) {
      try { await accessApi.assign(account.id, { role_id: role.id, permission_ids: customised ? chosen : undefined }); }
      catch (cause) { message = `Account created for ${username.trim()}, but their role wasn't saved: ${errorMessage(cause)} Give them one in Roles & access.`; }
    }
    onCreated(message, { inviteUrl: account.invite_url ?? null, password: invite ? null : password.trim() });
  }

  return <DashboardModal title="Add account" onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={create} className="space-y-4 text-sm text-navy">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">Username<input required minLength={2} maxLength={64} pattern="[A-Za-z][A-Za-z0-9._\-]+" title="Start with a letter, then letters, numbers, dots, dashes or underscores" value={username} onChange={(event) => setUsername(event.target.value)} className={inputClass} /></label>
        <label className="block">Email<input required type="email" maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} /></label>
        <label className="block">Role
          <select required value={type} onChange={(event) => { setType(event.target.value); setPicked(null); }} className={inputClass}>
            <option value="">Choose a role…</option>
            {superAdmin && <optgroup label="Staff">
              {access.data?.roles.map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_read_only ? " (view only)" : ""}</option>)}
              <option value={SUPER}>Super Admin (all permissions)</option>
            </optgroup>}
            <optgroup label="Other accounts">{OTHERS.map((value) => <option key={value} value={value}>{ROLE_LABELS[value]}</option>)}</optgroup>
          </select></label>
      </div>
      <InlineError message={access.error ? "The staff roles couldn't be loaded. Close this and try again." : null} />
      {role && <details className="rounded-2xl border border-line p-4">
        <summary className="cursor-pointer font-semibold">Permissions: {role.is_read_only ? "every page, no changes" : `${chosen.length} selected${customised ? " (custom)" : ""}`}</summary>
        <p className="my-3 text-xs text-muted">{customised ? "Changed from the role. Saved as this person's own custom role." : "Ticked from the role. Change them to give this person custom access."}</p>
        <PermissionChips all={access.data?.permissions ?? []} chosen={chosen} onChange={setPicked} disabled={busy || role.is_read_only} />
      </details>}
      {!invite && <div>
        <label htmlFor="temporary-password">Temporary password</label>
        <div className="mt-1 flex gap-2">
          <input id="temporary-password" required minLength={8} maxLength={128} autoComplete="off" spellCheck={false} aria-describedby="temporary-password-note" value={password} onChange={(event) => setPassword(event.target.value)} className={`${inputClass} mt-0!`} />
          <button type="button" disabled={busy} onClick={() => setPassword(newPassword())} className={ghostPill}>Generate</button>
        </div>
        <p id="temporary-password-note" className="mt-1 text-xs text-muted">At least 8 characters. They sign in with it once, then must choose their own.</p>
      </div>}
      <label className="flex items-start gap-3 rounded-2xl border border-line px-4 py-3"><input type="checkbox" className="mt-0.5 size-4" checked={invite} onChange={(event) => setInvite(event.target.checked)} />Email them a link to set their own password instead</label>
      <InlineError message={failure} />
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} onClick={onClose} className={ghostPill}>Cancel</button>
        <button type="submit" disabled={busy} className={solidPill}>{busy ? "Creating…" : "Create account"}</button>
      </div>
    </form>
  </DashboardModal>;
}
