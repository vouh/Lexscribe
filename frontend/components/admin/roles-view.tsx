"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { BadgeCheck, Check, LayoutDashboard, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-modal-provider";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { inputClass } from "@/components/ui/data-table";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { accessApi, type AccessRole, type Permission, type StaffAccess } from "@/lib/api/access";
import { ROLE_LABELS } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { useSession } from "@/lib/auth/access";
import { cn } from "@/lib/utils";

const SUPER = "super_admin";
const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
const viewOf = (id: string) => `${id.split(".")[0]}.view`;

/** Ticking an action also ticks seeing that section, and hiding a section clears its actions. The server does the same. */
function toggle(ids: string[], id: string, all: Permission[]) {
  if (ids.includes(id)) return ids.filter((other) => other !== id && !(id.endsWith(".view") && viewOf(other) === id));
  return [...new Set([...ids, id, ...all.filter((p) => p.id === viewOf(id)).map((p) => p.id)])];
}

function PermissionPicker({ all, chosen, onChange, disabled = false }: { all: Permission[]; chosen: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  return <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
    {[...new Set(all.map((p) => p.category))].map((category) => {
      const items = all.filter((p) => p.category === category);
      const every = items.every((p) => chosen.includes(p.id));
      return <fieldset key={category} disabled={disabled} className="min-w-0">
        <legend className="mb-2 flex w-full items-center justify-between gap-2 text-xs font-semibold text-muted">{category}
          {items.length > 1 && !disabled && <button type="button" className="text-violet hover:underline" aria-label={`${every ? "Clear" : "Select"} all in ${category}`}
            onClick={() => onChange(every ? chosen.filter((id) => !items.some((p) => p.id === id)) : [...new Set([...chosen, ...items.map((p) => p.id)])])}>{every ? "Clear" : "Select all"}</button>}
        </legend>
        <div className="space-y-1.5">
          {items.map((p) => <label key={p.id} className="flex items-start gap-2 text-sm text-navy">
            <input type="checkbox" className="mt-0.5" checked={chosen.includes(p.id)} onChange={() => onChange(toggle(chosen, p.id, all))} />{p.label}
          </label>)}
        </div>
      </fieldset>;
    })}
  </div>;
}

export function RolesView() {
  const { data, error, loading, reload } = useResource(async () => {
    const [permissions, roles, staff] = await Promise.all([accessApi.permissions(), accessApi.roles(), accessApi.staff()]);
    return { permissions, roles, staff };
  });
  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <div className="space-y-6">
    <AssignRole {...data} onSaved={reload} />
    <RoleLibrary {...data} onChanged={reload} />
  </div>;
}

type Data = { permissions: Permission[]; roles: AccessRole[]; staff: StaffAccess[] };

const STEPS = [
  { title: "Account", hint: "Choose the person", icon: UserRound },
  { title: "Role", hint: "Set their role", icon: BadgeCheck },
  { title: "Access", hint: "Check what they can do", icon: LayoutDashboard },
];

/** Three steps, left to right: the person, their role, then any changes just for them. */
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
  const customised = !!role && !role.is_read_only && !same(chosen, role.permission_ids);
  const base = role?.permission_ids ?? [];
  const added = chosen.filter((id) => !base.includes(id)).length;
  const removed = base.filter((id) => !chosen.includes(id)).length;
  const ready = [!!person, !!roleId, !!roleId && chosen.length > 0];
  const canSave = !!session?.super_admin && ready.every(Boolean) && !busy;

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
  async function apply(work: () => Promise<unknown>, done: string) {
    setBusy(true); setFailure(null); setNotice(null);
    try { await work(); setNotice(done); setPersonId(""); setRoleId(""); setChosen([]); setStep(0); onSaved(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!person) return;
    if (roleId === SUPER) {
      if (!await confirm({ title: "Make Super Admin?", message: `${person.name} will be able to do everything, including changing other people's access. This can't be undone here.`, confirmLabel: "Make Super Admin", tone: "danger" })) return;
      return apply(() => accessApi.assign(person.id, { super_admin: true }), `${person.name} is now a Super Admin.`);
    }
    if (person.account !== "admin" && !await confirm({ title: "Give admin access?", message: `${person.name} is a worker. They will get the admin dashboard as well as their worker dashboard.`, confirmLabel: "Give access" })) return;
    await apply(() => accessApi.assign(person.id, { role_id: roleId, permission_ids: customised ? chosen : undefined }), `${person.name} now has the ${role?.name} role${customised ? " with their own changes" : ""}.`);
  }
  async function removeAccess() {
    if (!person || !await confirm({ title: "Remove access?", message: `${person.name} will still be able to sign in, but won't be able to open anything in the admin dashboard.`, confirmLabel: "Remove access", tone: "danger" })) return;
    await apply(() => accessApi.assign(person.id, {}), `${person.name} no longer has admin access.`);
  }

  return <Card className="space-y-6">
    <div>
      <h2 className="font-display text-lg font-semibold text-navy">Roles &amp; access</h2>
      <p className="mt-1 text-sm text-muted">Choose the person, give them a role, then check what they can do. Changes apply straight away.</p>
    </div>
    <ol className="mx-auto grid max-w-2xl grid-cols-3 gap-2">
      {STEPS.map(({ title, hint, icon: Icon }, index) => {
        const active = step === index;
        return <li key={title}><button type="button" onClick={() => setStep(index)} disabled={index > 0 && !ready[index - 1]} aria-current={active ? "step" : undefined}
          className="flex w-full flex-col items-center text-center disabled:cursor-not-allowed disabled:opacity-50">
          <span className={cn("relative grid size-20 place-items-center rounded-full border-2 bg-surface", active ? "border-navy text-navy" : ready[index] ? "border-amber text-navy" : "border-line text-muted")}>
            <Icon className="size-8" strokeWidth={1.6} aria-hidden />
            {ready[index] && <span className="absolute -right-0.5 bottom-0 grid size-6 place-items-center rounded-full bg-amber text-on-accent"><Check className="size-3.5" aria-label="Done" /></span>}
          </span>
          <span className="mt-2 text-sm font-semibold text-navy">{title}</span>
          <span className="text-xs text-muted">{hint}</span>
        </button></li>;
      })}
    </ol>
    <div className="mx-auto max-w-3xl rounded-card border border-line p-4">
      {step === 0 && <label className="block text-sm font-semibold text-navy">Person
        <select value={personId} disabled={busy} onChange={(event) => choosePerson(event.target.value)} className={cn(inputClass, "font-normal")}>
          <option value="">Choose a person</option>
          {[["Staff", editable.filter((p) => p.account === "admin")], ["Workers", editable.filter((p) => p.account !== "admin")]].map(([label, people]) =>
            (people as StaffAccess[]).length > 0 && <optgroup key={label as string} label={label as string}>{(people as StaffAccess[]).map((p) =>
              <option key={p.id} value={p.id}>{p.name} · {p.email} · {p.account === "admin" ? p.role_name ?? "No role yet" : ROLE_LABELS[p.account] ?? p.account}</option>)}</optgroup>)}
        </select>
      </label>}
      {step === 1 && <label className="block text-sm font-semibold text-navy">Role for {person?.name}
        <select value={roleId} disabled={busy} onChange={(event) => chooseRole(event.target.value)} className={cn(inputClass, "font-normal")}>
          <option value="">Choose a role</option>
          {roles.filter((item) => !item.base_role_id).map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_read_only ? " (every page, no changes)" : ""}</option>)}
          <option value={SUPER}>Super Admin (everything)</option>
        </select>
      </label>}
      {step === 2 && <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-navy">{roleId === SUPER ? "Super Admins can do everything, including changing other people's access."
            : role?.is_read_only ? "Read Only opens every page and changes nothing."
            : customised ? <>Changed from <strong>{role?.name}</strong>. This is saved for {person?.name} only; the role stays the same.</>
            : <>Exactly what <strong>{role?.name}</strong> grants. Tick or untick to change it for {person?.name} only.</>}</p>
          {role && !role.is_read_only && <div className="flex gap-2">
            <Button variant="secondary" className="px-3 py-1.5" disabled={busy} onClick={() => setChosen(everything)}>Select all</Button>
            <Button variant="secondary" className="px-3 py-1.5" disabled={busy || !customised} onClick={() => setChosen(role.permission_ids)}>Match role</Button>
          </div>}
        </div>
        <PermissionPicker all={permissions} chosen={chosen} onChange={setChosen} disabled={busy || roleId === SUPER || !!role?.is_read_only} />
        <p className="text-xs text-muted">{chosen.length} of {permissions.length} permissions{customised && ` · ${added} added, ${removed} removed from ${role?.name}`}</p>
      </div>}
    </div>
    <InlineError message={failure} />
    {notice && <p role="status" className="text-center text-sm text-success-ink">{notice}</p>}
    {session?.super_admin && <div className="flex flex-wrap justify-center gap-3">
      {person?.role_id && <Button variant="secondary" disabled={busy} onClick={() => void removeAccess()}>Remove access</Button>}
      <Button disabled={!canSave} onClick={() => void save()}>{busy ? "Saving…" : "Save changes"}</Button>
    </div>}
  </Card>;
}

function RoleLibrary({ permissions, roles, staff, onChanged }: Data & { onChanged: () => void }) {
  const confirm = useConfirm();
  const manage = !!useSession()?.super_admin;
  const [editing, setEditing] = useState<AccessRole | "new" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const shared = roles.filter((role) => !role.base_role_id);

  async function remove(role: AccessRole) {
    if (!await confirm({ title: "Delete role?", message: `The ${role.name} role will be deleted. This can't be undone.`, confirmLabel: "Delete", tone: "danger" })) return;
    setFailure(null);
    try { await accessApi.deleteRole(role.id); } catch (cause) { setFailure(errorMessage(cause)); }
    onChanged();
  }
  return <Card>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-display text-lg font-semibold text-navy">Role library</h2><p className="mt-1 text-sm text-muted">Each role is a set of permissions you can give to people.</p></div>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={onChanged}>Refresh</Button>
        {manage && <Button onClick={() => setEditing("new")}><Plus className="size-4" aria-hidden />Add role</Button>}
      </div>
    </div>
    <InlineError message={failure} />
    <ul className="divide-y divide-line-neutral">
      <li className="py-4"><RoleSummary name="Super Admin" note="Everything, including roles" people={staff.filter((p) => p.super_admin).map((p) => p.name)} builtIn /></li>
      {shared.map((role) => {
        const own = roles.filter((item) => item.base_role_id === role.id).flatMap((item) => item.members.map((m) => `${m.name} (customised)`));
        const people = [...role.members.map((m) => m.name), ...own];
        return <li key={role.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
          <RoleSummary name={role.name} builtIn={role.is_read_only} people={people} note={role.is_read_only ? "Every page, no changes" : `${role.permission_ids.length} of ${permissions.length} permissions`} />
          {manage && <div className="flex gap-2">
            <Button variant="secondary" className="px-3 py-2" aria-label={`Edit ${role.name}`} onClick={() => setEditing(role)}><Pencil className="size-4" aria-hidden />{role.is_read_only ? "Assign people" : "Edit"}</Button>
            {!role.is_read_only && <Button variant="secondary" className="px-3 py-2" disabled={people.length > 0} title={people.length ? "Give the people on this role another role first" : "Delete"} aria-label={`Delete ${role.name}`} onClick={() => void remove(role)}><Trash2 className="size-4" aria-hidden /></Button>}
          </div>}
        </li>;
      })}
    </ul>
    {editing && <RoleDialog role={editing === "new" ? null : editing} permissions={permissions} staff={staff} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setFailure(null); onChanged(); }} />}
  </Card>;
}

function RoleSummary({ name, note, people, builtIn }: { name: string; note: string; people: string[]; builtIn: boolean }) {
  return <div className="min-w-0 flex-1">
    <p className="flex flex-wrap items-center gap-2 font-semibold text-navy">{name}{builtIn && <Badge tone="neutral">Built in</Badge>}</p>
    <p className="mt-1 text-xs text-muted">{note}</p>
    <p className="mt-1 text-xs break-words text-muted">{people.length ? people.join(", ") : "Nobody has this role"}</p>
  </div>;
}

function RoleDialog({ role, permissions, staff, onClose, onSaved }: { role: AccessRole | null; permissions: Permission[]; staff: StaffAccess[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(role?.name ?? "");
  const [chosen, setChosen] = useState<string[]>(role?.permission_ids ?? []);
  // Staff accounts only. Giving a worker admin access is done above, where it is confirmed.
  const team = staff.filter((person) => person.account === "admin");
  const [before] = useState(() => team.filter((person) => role && person.role_id === role.id).map((person) => person.id));
  const [members, setMembers] = useState(before);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setFailure(null);
    try {
      if (!role) await accessApi.createRole(name, chosen);
      else {
        if (!role.is_read_only) await accessApi.updateRole(role.id, name, chosen);
        for (const id of members.filter((item) => !before.includes(item))) await accessApi.assign(id, { role_id: role.id });
        for (const id of before.filter((item) => !members.includes(item))) await accessApi.assign(id, {});
      }
      onSaved();
    }
    catch (cause) { setFailure(errorMessage(cause)); setBusy(false); }
  }
  return <DashboardModal title={role ? `Edit ${role.name}` : "Add role"} onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={save} className="space-y-5">
      <label className="block text-sm font-semibold text-navy">Role name<input required maxLength={80} disabled={role?.is_read_only} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. QA Lead" className={cn(inputClass, "font-normal")} /></label>
      {role?.is_read_only ? <p className="text-sm text-muted">Read Only opens every page and changes nothing.</p>
        : <PermissionPicker all={permissions} chosen={chosen} onChange={setChosen} disabled={busy} />}
      {role && team.length > 0 && <fieldset disabled={busy}>
        <legend className="mb-2 text-sm font-semibold text-navy">Staff on this role</legend>
        <div className="space-y-1.5">{team.map((person) => <label key={person.id} className="flex items-start gap-2 text-sm text-navy">
          <input type="checkbox" className="mt-0.5" checked={members.includes(person.id)} onChange={() => setMembers((ids) => ids.includes(person.id) ? ids.filter((id) => id !== person.id) : [...ids, person.id])} />
          <span className="min-w-0 break-words">{person.name} <span className="text-xs text-muted">{person.email} · {person.role_name ?? "No role yet"}</span></span>
        </label>)}</div>
        <p className="mt-2 text-xs text-muted">Each person has one role: ticking moves them to this one, and unticking leaves them with no access.</p>
      </fieldset>}
      <InlineError message={failure} />
      <div className="flex justify-end gap-3"><Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button disabled={busy || !name.trim() || !chosen.length}>{busy ? "Saving…" : "Save role"}</Button></div>
    </form>
  </DashboardModal>;
}
