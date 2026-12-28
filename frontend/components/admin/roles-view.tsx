"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { CircleCheck, CirclePlus, Plus } from "lucide-react";
import { StepIcon } from "@/components/admin/step-icon";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { inputClass } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { accessApi, type AccessRole, type Permission, type StaffAccess } from "@/lib/api/access";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { useSession } from "@/lib/auth/access";
import { cn } from "@/lib/utils";

export const SUPER = "super_admin";
const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
const viewOf = (id: string) => `${id.split(".")[0]}.view`;
const label = "text-[10px] font-medium tracking-[0.2em] text-muted uppercase";
const panel = "rounded-2xl border border-line bg-surface";
const pill = "inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-[11px] font-semibold tracking-[0.14em] uppercase disabled:cursor-not-allowed disabled:opacity-50";
const outline = `${pill} border border-line bg-surface hover:border-amber`;
export const ghostPill = `${outline} text-navy`;
export const solidPill = `${pill} bg-amber text-on-accent hover:opacity-90`;

/** Ticking an action also ticks seeing that section, and hiding a section clears its actions. The server does the same. */
export function togglePermission(ids: string[], id: string, all: Permission[]) {
  if (ids.includes(id)) return ids.filter((other) => other !== id && !(id.endsWith(".view") && viewOf(other) === id));
  return [...new Set([...ids, id, ...all.filter((p) => p.id === viewOf(id)).map((p) => p.id)])];
}

export const permissionGroups = (all: Permission[]): [string, Permission[]][] =>
  [...new Set(all.map((p) => p.category))].map((category) => [category, all.filter((p) => p.category === category)]);

/** Permissions as rounded buttons, grouped by section. */
export function PermissionChips({ all, chosen, onChange, disabled = false }: { all: Permission[]; chosen: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  return <div className="space-y-4">
    {permissionGroups(all).map(([category, items]) => <div key={category} role="group" aria-label={category}>
      <p className={label}>{category}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {items.map((permission) => {
          const on = chosen.includes(permission.id);
          const Icon = on ? CircleCheck : CirclePlus;
          return <button key={permission.id} type="button" role="checkbox" aria-checked={on} disabled={disabled} onClick={() => onChange(togglePermission(chosen, permission.id, all))}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-left text-xs transition-colors disabled:cursor-default", on ? "border-amber bg-amber/15 text-navy" : "border-line text-muted hover:border-amber")}>
            <Icon className="size-4 shrink-0" aria-hidden />{permission.label}
          </button>;
        })}
      </div>
    </div>)}
  </div>;
}

type Data = { permissions: Permission[]; roles: AccessRole[]; staff: StaffAccess[] };

export function RolesView() {
  const { data, error, loading, reload } = useResource(async (): Promise<Data> => {
    const [permissions, roles, staff] = await Promise.all([accessApi.permissions(), accessApi.roles(), accessApi.staff()]);
    return { permissions, roles, staff };
  });
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <div className="space-y-6">
    <AssignRole {...data} onSaved={reload} />
    <RoleLibrary {...data} refreshing={loading} onChanged={reload} />
  </div>;
}

const STEPS = [
  { title: "Account", hint: "Choose member", sub: "Select the member", icon: "person" },
  { title: "Role", hint: "Choose role", sub: "Set their main role", icon: "badge" },
  { title: "Access", hint: "Choose access", sub: "Choose dashboards", icon: "dashboard" },
] as const;

function AssignRole({ permissions, roles, staff, onSaved }: Data & { onSaved: () => void }) {
  const confirm = useConfirm();
  const session = useSession();
  const linked = useSearchParams().get("account");
  const editable = staff.filter((person) => !person.super_admin);
  const start = editable.find((person) => person.id === linked);
  const [step, setStep] = useState(start ? 1 : 0);
  const [personId, setPersonId] = useState(start?.id ?? "");
  const [roleId, setRoleId] = useState(start?.role_id ?? "");
  const [chosen, setChosen] = useState<string[]>(start?.permission_ids ?? []);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const person = editable.find((item) => item.id === personId);
  const role = roles.find((item) => item.id === roleId);
  const everything = permissions.map((p) => p.id);
  const isSuper = roleId === SUPER;
  const roleName = isSuper ? "Super Admin" : role?.name;
  const base = role?.permission_ids ?? [];
  const customised = !!role && !role.is_read_only && !same(chosen, base);
  const added = chosen.filter((id) => !base.includes(id)).length;
  const removed = base.filter((id) => !chosen.includes(id)).length;
  const done = [!!person, !!roleId, !!roleId && chosen.length > 0];
  const canSave = !!session?.super_admin && !!person && !!roleId && !busy;

  function choosePerson(id: string) {
    const next = editable.find((item) => item.id === id);
    setPersonId(id); setRoleId(next?.role_id ?? ""); setChosen(next?.role_id ? next.permission_ids : []);
    setFailure(null); setNotice(null);
    if (next) setStep(1);
  }
  function chooseRole(id: string) {
    setRoleId(id); setChosen(id === SUPER ? everything : roles.find((item) => item.id === id)?.permission_ids ?? []);
    if (id) setStep(2);
  }
  async function save() {
    if (!person) return;
    if (!isSuper && !chosen.length) { setFailure("Choose at least one permission for this account."); return; }
    if (isSuper) {
      if (!await confirm({ title: "Make Super Admin?", message: `Make ${person.name} a Super Admin? They will have access to everything, including accounts and settings.`, confirmLabel: "Make Super Admin", tone: "danger" })) return;
    } else if (person.account !== "admin" && !await confirm({ title: "Give admin access?", message: `${person.name} is a worker. They will get the admin dashboard as well as their worker dashboard.`, confirmLabel: "Give access" })) return;
    setBusy(true); setFailure(null); setNotice(null);
    try {
      await accessApi.assign(person.id, isSuper ? { super_admin: true } : { role_id: roleId, permission_ids: customised ? chosen : undefined });
      setNotice(isSuper ? `${person.name} is now a Super Admin with access to everything.`
        : customised ? `${person.name} now has ${chosen.length} permissions, saved as their own version of ${roleName}.`
        : `${person.name}'s role and access have been updated.`);
      if (isSuper) { setPersonId(""); setRoleId(""); setChosen([]); setStep(0); }
      onSaved();
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <section className="px-1 py-2 sm:px-2">
    <h2 className="font-display text-[28px] leading-tight text-navy sm:text-[32px]">Roles &amp; access</h2>
    <div className="mx-auto mt-10 max-w-3xl text-center">
      <p className="font-display text-[17px] text-navy sm:text-[18px]">Tap the three bubbles from left to right to update a member.</p>
      <p className="mt-1.5 text-sm text-muted">Choose the account, set their primary role, then select the dashboards they can access.</p>
    </div>
    <div className="mx-auto mt-10 grid max-w-3xl grid-cols-3 gap-2 sm:gap-8">
      {STEPS.map(({ title, hint, sub, icon }, index) => {
        const active = step === index;
        return <button key={title} type="button" onClick={() => setStep(index)} disabled={index > 0 && !done[index - 1]} aria-current={active ? "step" : undefined}
          className="flex min-w-0 flex-col items-center text-center disabled:cursor-not-allowed">
          <span className={cn("grid size-[88px] place-items-center rounded-full border-[3px] bg-surface transition sm:size-[104px]",
            active ? "border-navy text-navy shadow-[0_8px_24px_-12px_rgba(0,0,0,0.45)]" : done[index] ? "border-amber text-terracotta" : "border-line text-muted")}>
            <StepIcon name={icon} filled={active} />
          </span>
          <span className={cn("mt-3 text-[11px] font-semibold tracking-[0.18em] uppercase", active || done[index] ? "text-navy" : "text-muted")}>{title}</span>
          <span className={cn("mt-1 text-sm", active ? "text-navy" : "text-muted")}>{hint}</span>
          <span className="mt-0.5 hidden text-xs text-muted sm:block">{sub}</span>
        </button>;
      })}
    </div>

    <div className={cn(panel, "mx-auto mt-8 min-h-[118px] max-w-2xl p-4 sm:p-5")}>
      {step === 0 && <label className="block"><span className={label}>Staff account</span>
        <select value={personId} disabled={busy} onChange={(event) => choosePerson(event.target.value)} className={cn(inputClass, "mt-2")}>
          <option value="">Choose a staff member…</option>
          {[["Staff", editable.filter((p) => p.account === "admin")] as const, ["Workers", editable.filter((p) => p.account !== "admin")] as const].map(([group, people]) =>
            people.length > 0 && <optgroup key={group} label={group}>{people.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.email}</option>)}</optgroup>)}
        </select>
        <span className="mt-2 block text-xs text-muted">Existing Super Admins are protected and not listed here.</span>
      </label>}
      {step === 1 && <label className="block"><span className={label}>Primary role for {person?.name ?? "this account"}</span>
        <select value={roleId} disabled={busy} onChange={(event) => chooseRole(event.target.value)} className={cn(inputClass, "mt-2")}>
          <option value="">Choose a role…</option>
          <option value={SUPER}>Super Admin · full access to everything</option>
          {roles.filter((item) => !item.base_role_id).map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_read_only ? " · view only" : ""}</option>)}
        </select>
        <span className="mt-2 block text-xs text-muted">Selecting a role replaces this account&apos;s current role assignments.{person && person.roles.length > 0 && ` Now: ${person.roles.join(", ")}.`}</span>
      </label>}
      {step === 2 && (role?.is_read_only ? <p className="rounded-xl border border-line bg-cream p-3 text-sm text-navy">Sees every live dashboard page, including settings. Cannot edit, send, or create accounts.</p> : <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 basis-60">
            <p className={label}>Access for {person?.name ?? "this account"}</p>
            <p className="mt-1 text-xs text-muted">{isSuper ? "Super Admin always has every permission, including accounts and settings. Give it to owners only."
              : `Starts with ${roleName}'s permissions. Tick or untick anything from the whole system.`}</p>
          </div>
          {!isSuper && <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => setChosen(everything)} className={cn(ghostPill, "px-3 py-1.5")}>Select all</button>
            <button type="button" disabled={busy} onClick={() => setChosen(base)} className={cn(ghostPill, "px-3 py-1.5")}>Match role</button>
          </div>}
        </div>
        <div className="mt-4"><PermissionChips all={permissions} chosen={chosen} onChange={setChosen} disabled={busy || isSuper} /></div>
        <p className="mt-4 text-xs text-muted">{isSuper ? `All ${permissions.length} permissions.`
          : customised ? `${chosen.length} of ${permissions.length} permissions · ${added} added, ${removed} removed from ${roleName}. Saved as a personal role, so ${roleName} itself doesn't change.`
          : `${chosen.length} of ${permissions.length} permissions · exactly ${roleName}.`}</p>
      </div>)}
    </div>
    <div className="mx-auto mt-4 max-w-2xl empty:hidden"><InlineError message={failure} />{notice && <p role="status" className="text-center text-sm text-success-ink">{notice}</p>}</div>
    <button type="button" onClick={() => void save()} disabled={!canSave}
      className="mx-auto mt-8 flex min-h-[54px] w-full max-w-2xl items-center justify-center rounded-full bg-amber text-base font-medium tracking-wide text-on-accent disabled:cursor-not-allowed disabled:opacity-40">
      {busy ? "Saving changes…" : "Save changes"}
    </button>
  </section>;
}

function RoleLibrary({ permissions, roles, staff, refreshing, onChanged }: Data & { refreshing: boolean; onChanged: () => void }) {
  const confirm = useConfirm();
  const manage = !!useSession()?.super_admin;
  const [editing, setEditing] = useState<AccessRole | "new" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove(role: AccessRole) {
    const people = role.members.map((member) => member.name).join(", ");
    if (!await confirm({ title: `Delete role "${role.name}"?`, message: `${people ? `${people} will lose the access this role gives. ` : ""}This can't be undone.`, confirmLabel: "Delete", tone: "danger" })) return;
    setBusy(true); setFailure(null); setNotice(null);
    try { await accessApi.deleteRole(role.id); setEditing(null); setNotice("Role deleted."); } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); onChanged(); }
  }
  const row = (key: string, name: string, badge: string | null, count: number, members: number, actions?: ReactNode) =>
    <li key={key} className="flex flex-col gap-3 border-t border-line-neutral px-5 py-4 first:border-t-0 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-display text-base text-navy">{name}{badge && <Badge tone="neutral">{badge}</Badge>}</p>
        <p className="text-sm text-muted">{count} permissions · {members} {members === 1 ? "member" : "members"}</p>
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </li>;

  return <>
    <section className={cn(panel, "flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6")}>
      <div><h3 className="font-display text-lg text-navy">Role library</h3><p className="mt-1 text-sm text-muted">Create roles and choose the permissions each one grants.</p></div>
      <div className="flex gap-2">
        <button type="button" onClick={onChanged} disabled={refreshing} className={ghostPill}>{refreshing ? "Refreshing…" : "Refresh"}</button>
        {manage && <button type="button" onClick={() => { setEditing("new"); setNotice(null); }} className={solidPill}><Plus className="size-4" aria-hidden />Add role</button>}
      </div>
    </section>
    <InlineError message={failure} />
    {notice && <p role="status" className="text-sm text-success-ink">{notice}</p>}
    {editing && <RoleEditor key={editing === "new" ? "new" : editing.id} role={editing === "new" ? null : editing} permissions={permissions} staff={staff}
      onClose={() => setEditing(null)} onSaved={(message) => { setEditing(null); setFailure(null); setNotice(message); onChanged(); }} />}
    <section className={cn(panel, "overflow-hidden")}><ul>
      {row(SUPER, "Super Admin", "All permissions", permissions.length, staff.filter((p) => p.super_admin).length)}
      {roles.map((role) => row(role.id, role.name, role.is_read_only ? "View only" : null, role.permission_ids.length, role.members.length, manage && <>
        <button type="button" disabled={busy} aria-label={`Edit ${role.name}`} onClick={() => { setEditing(role); setNotice(null); }} className={ghostPill}>{role.is_read_only ? "Assign emails" : "Edit"}</button>
        {!role.is_read_only && <button type="button" disabled={busy} aria-label={`Delete ${role.name}`} onClick={() => void remove(role)} className={cn(outline, "text-error")}>Delete</button>}
      </>))}
    </ul></section>
  </>;
}

const tickBox = "flex cursor-pointer items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2 text-sm text-navy";

function RoleEditor({ role, permissions, staff, onClose, onSaved }: { role: AccessRole | null; permissions: Permission[]; staff: StaffAccess[]; onClose: () => void; onSaved: (message: string) => void }) {
  const [name, setName] = useState(role?.name ?? "");
  const [chosen, setChosen] = useState<string[]>(role?.permission_ids ?? []);
  const [members, setMembers] = useState<string[]>(role?.members.map((member) => member.id) ?? []);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Staff accounts, and anyone already on the role who isn't in that list, such as someone suspended.
  const team = [...staff.filter((person) => person.account === "admin"), ...(role?.members.filter((member) => !staff.some((person) => person.id === member.id)) ?? [])];

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!role?.is_read_only && !chosen.length) { setFailure("Choose at least one permission."); return; }
    setBusy(true); setFailure(null);
    try {
      if (!role) await accessApi.createRole(name, chosen);
      else await accessApi.updateRole(role.id, role.is_read_only ? { member_ids: members } : { name, permission_ids: chosen, member_ids: members });
      onSaved(!role ? "Role created." : role.is_read_only ? "Read Only members updated." : "Role updated.");
    } catch (cause) { setFailure(errorMessage(cause)); setBusy(false); }
  }
  return <form onSubmit={save} className={cn(panel, "space-y-5 p-6")}>
    <label className="block max-w-md"><span className={label}>Role name</span>
      <input required autoFocus={!role} maxLength={80} value={name} disabled={busy || role?.is_read_only} onChange={(event) => setName(event.target.value)} placeholder="e.g. Manager" className={inputClass} /></label>
    {role?.is_read_only ? <p className="text-sm text-muted">Read Only always sees the live dashboard and cannot change, send, or create anything. Choose who has it here.</p>
      : permissionGroups(permissions).map(([category, items]) => <fieldset key={category} disabled={busy}>
        <legend className="mb-2 font-display text-[15px] text-navy">{category}</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{items.map((permission) => <label key={permission.id} className={tickBox}>
          <input type="checkbox" className="size-4 shrink-0" checked={chosen.includes(permission.id)} onChange={() => setChosen(togglePermission(chosen, permission.id, permissions))} />{permission.label}
        </label>)}</div>
      </fieldset>)}
    {role && team.length > 0 && <fieldset disabled={busy}>
      <legend className={cn(label, "mb-2")}>Staff on this role</legend>
      <div className="flex flex-wrap gap-2">{team.map((person) => <label key={person.id} title={person.name} className={tickBox}>
        <input type="checkbox" className="size-4 shrink-0" checked={members.includes(person.id)} onChange={() => setMembers((ids) => ids.includes(person.id) ? ids.filter((id) => id !== person.id) : [...ids, person.id])} />
        <span className="break-all">{person.email}</span>
      </label>)}</div>
    </fieldset>}
    <InlineError message={failure} />
    <div className="flex gap-2">
      <button type="submit" disabled={busy} className={solidPill}>{busy ? "Saving…" : role ? "Save role" : "Create role"}</button>
      <button type="button" disabled={busy} onClick={onClose} className={ghostPill}>Cancel</button>
    </div>
  </form>;
}
