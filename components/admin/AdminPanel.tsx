"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, Card, Chip, FieldError, Spinner, buttonStyles, cx, inputStyles, labelStyles } from "@/components/resume/ui";
import { ClientApiError } from "@/lib/client/api";
import { errorMessage, request } from "@/lib/client/request";
import type { Role } from "@/types/profile";

interface AdminUser {
  id: string;
  username: string;
  role: Role;
}

const ROLES: Role[] = ["admin", "business_developer"];
const ROLE_LABEL: Record<Role, string> = { admin: "Admin", business_developer: "Business Developer" };

export function AdminPanel() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [{ users }, me] = await Promise.all([
        request<{ users: AdminUser[] }>("/api/admin/users"),
        request<{ profile: { id: string } }>("/api/auth/me"),
      ]);
      setUsers(users);
      setCurrentId(me.profile?.id ?? null);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorMessage(err, "The admin data could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <div>
      <PageHeader title="Admin" description="Manage user passwords and review role assignments." />

      {loadError ? <div className="mb-4"><Alert>{loadError}</Alert></div> : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <PasswordSection users={users} currentId={currentId} loading={loading} />
        <RolesSection users={users} loading={loading} />
      </div>
    </div>
  );
}

function PasswordSection({ users, currentId, loading }: { users: AdminUser[]; currentId: string | null; loading: boolean }) {
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setFieldError(null);
    setSuccess(null);
    if (!userId) return setError("Choose a user.");
    setBusy(true);
    try {
      await request(`/api/admin/users/${userId}/password`, { method: "POST", body: { password } });
      const changed = users.find((u) => u.id === userId);
      // Changing your own password invalidates your current session too.
      if (userId === currentId) {
        window.location.href = "/login";
        return;
      }
      setSuccess(`Password updated for “${changed?.username ?? "user"}”. They have been signed out of all sessions and must log in again.`);
      setPassword("");
      setUserId("");
    } catch (err) {
      if (err instanceof ClientApiError && err.fields?.password) setFieldError(err.fields.password);
      setError(errorMessage(err, "The password could not be changed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Change a user's password" description="Sets a new password and signs that user out of all sessions and devices.">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="admin-user" className={labelStyles}>User</label>
          <select
            id="admin-user"
            className={inputStyles}
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            disabled={busy || loading}
          >
            <option value="">{loading ? "Loading users…" : "Select a user…"}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.username} ({ROLE_LABEL[u.role]}){u.id === currentId ? " — you" : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="admin-password" className={labelStyles}>New password</label>
          <input
            id="admin-password"
            type="text"
            autoComplete="off"
            className={inputStyles}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 4 characters"
            disabled={busy}
            aria-invalid={Boolean(fieldError)}
          />
          <FieldError message={fieldError ?? undefined} />
        </div>

        {userId && userId === currentId ? (
          <Alert tone="warning">This is your own account — you will be signed out and must log in again with the new password.</Alert>
        ) : null}
        {success ? <Alert tone="info">{success}</Alert> : null}
        {error ? <Alert>{error}</Alert> : null}

        <button type="submit" disabled={busy || !userId || !password} className={cx(buttonStyles.primary, "w-full")}>
          {busy ? <><Spinner /> Updating…</> : "Set password"}
        </button>
      </form>
    </Card>
  );
}

function RolesSection({ users, loading }: { users: AdminUser[]; loading: boolean }) {
  return (
    <Card title="Roles & users" description="All roles in the application and the users assigned to each.">
      {loading ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>
      ) : (
        <div className="space-y-4">
          {ROLES.map((role) => {
            const members = users.filter((u) => u.role === role);
            return (
              <div key={role}>
                <div className="mb-1.5 flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{ROLE_LABEL[role]}</h3>
                  <Chip tone={role === "admin" ? "accent" : "neutral"}>{members.length}</Chip>
                </div>
                {members.length === 0 ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">No users.</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {members.map((u) => (
                      <li key={u.id} className="rounded-lg bg-zinc-100 px-2.5 py-1 text-sm text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                        {u.username}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
