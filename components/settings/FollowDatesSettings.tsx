"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, Card, FieldError, Spinner, buttonStyles, cx, inputStyles, labelStyles } from "@/components/resume/ui";
import { ClientApiError } from "@/lib/client/api";
import { errorMessage, request } from "@/lib/client/request";

interface FollowUpSetting {
  followUpNumber: number;
  days: number;
}

const MIN_DAYS = 1;
const MAX_DAYS = 20;

/**
 * Admin editor for the four follow-up intervals (in days). These drive the
 * "Next Follow-Up Update" date in the Job Details modal: each attempt's next
 * follow-up is its attempt date plus the matching interval here.
 */
export function FollowDatesSettings() {
  const [settings, setSettings] = useState<FollowUpSetting[]>([]);
  const [values, setValues] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<string | null>(null);

  const apply = useCallback((next: FollowUpSetting[]) => {
    setSettings(next);
    setValues(Object.fromEntries(next.map((s) => [s.followUpNumber, String(s.days)])));
  }, []);

  const load = useCallback(async () => {
    setSuccess(null);
    setError(null);
    setFields({});
    try {
      const { settings } = await request<{ settings: FollowUpSetting[] }>("/api/admin/follow-up-settings");
      apply(settings);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorMessage(err, "Follow date settings could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setFields({});
    setSuccess(null);
    try {
      const body = { settings: Object.fromEntries(settings.map((s) => [s.followUpNumber, Number(values[s.followUpNumber])])) };
      const { settings: saved } = await request<{ settings: FollowUpSetting[] }>("/api/admin/follow-up-settings", {
        method: "PUT",
        body,
      });
      apply(saved);
      setSuccess("Follow date settings saved. They apply to follow-up scheduling across the app.");
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "The settings could not be saved.");
      setFields(err instanceof ClientApiError ? (err.fields ?? {}) : {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      {loadError ? (
        <div className="mb-4">
          <Alert>{loadError}</Alert>
        </div>
      ) : null}

      <Card
        title="Follow dates"
        description="Days between an attempt and its next follow-up. Each value is the interval for that follow-up number (1–20 days)."
      >
        {loading ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>
        ) : (
          <form onSubmit={save} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {settings.map((s) => {
                const id = `follow-up-${s.followUpNumber}`;
                return (
                  <div key={s.followUpNumber}>
                    <label htmlFor={id} className={labelStyles}>
                      Follow-Up {s.followUpNumber}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={id}
                        type="number"
                        inputMode="numeric"
                        min={MIN_DAYS}
                        max={MAX_DAYS}
                        step={1}
                        className={cx(inputStyles, "w-24 tabular-nums")}
                        value={values[s.followUpNumber] ?? ""}
                        onChange={(e) => setValues((v) => ({ ...v, [s.followUpNumber]: e.target.value }))}
                        disabled={saving}
                        aria-invalid={Boolean(fields[String(s.followUpNumber)])}
                      />
                      <span className="text-sm text-zinc-500 dark:text-zinc-400">days</span>
                    </div>
                    <FieldError message={fields[String(s.followUpNumber)]} />
                  </div>
                );
              })}
            </div>

            {success ? <Alert tone="info">{success}</Alert> : null}
            {error ? <Alert>{error}</Alert> : null}

            <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <button type="button" className={buttonStyles.secondary} onClick={() => void load()} disabled={saving}>
                Reset
              </button>
              <button type="submit" className={cx(buttonStyles.primary)} disabled={saving || settings.length === 0}>
                {saving ? <Spinner /> : null}
                Save changes
              </button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
