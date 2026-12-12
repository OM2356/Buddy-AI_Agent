import React, { useEffect, useState } from 'react';
import { Bell, Check, RefreshCw, Trash2, AlertCircle } from 'lucide-react';
import type { ReminderItem, SupportedLanguage } from '../../shared/types';
import { ApiClientError, api } from '../lib/api';
import { getCopy } from '../lib/i18n';

export function RemindersPage({ language }: { language: SupportedLanguage }) {
  const copy = getCopy(language);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('medication');
  const [dueAt, setDueAt] = useState(() => new Date(Date.now() + 3600_000).toISOString().slice(0, 16));
  const [recurrence, setRecurrence] = useState('daily');
  const [channel, setChannel] = useState('app');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const res = await api.listReminders();
    setReminders(res.reminders);
  }

  useEffect(() => {
    let active = true;
    api
      .listReminders()
      .then((res) => {
        if (active) setReminders(res.reminders);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiClientError ? err.message : 'Unable to load reminders.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await api.createReminder({ title, category, dueAt, recurrence, channel });
      setTitle('');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create reminder.');
    } finally {
      setSaving(false);
    }
  }

  async function runAction(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Reminder action failed.');
    }
  }

  return (
    <div className="space-y-8 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl dark:text-white">{copy.tileRemindersTitle}</h1>
        <p className="mt-1 text-base text-stone-600 dark:text-slate-300">
          Schedule medicines, doctor appointments, and hydration check-ins with retry and confirmation tracking.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="hc-surface grid grid-cols-1 gap-4 rounded-2xl border border-stone-200 bg-white p-6 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="sm:col-span-2">
          <label htmlFor="rem-title" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
            Reminder Title
          </label>
          <input
            id="rem-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Evening Blood Pressure Tablet"
            className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-4 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>

        <div>
          <label htmlFor="rem-cat" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
            Category
          </label>
          <select
            id="rem-cat"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="medication">Medication</option>
            <option value="appointment">Appointment</option>
            <option value="hydration">Hydration</option>
            <option value="family">Family Call</option>
          </select>
        </div>

        <div>
          <label htmlFor="rem-due" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
            Time
          </label>
          <input
            id="rem-due"
            type="datetime-local"
            required
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>

        <div>
          <label htmlFor="rem-rec" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
            Repeat
          </label>
          <select
            id="rem-rec"
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="once">Once</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </div>

        <div>
          <label htmlFor="rem-channel" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
            Channel
          </label>
          <select
            id="rem-channel"
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="app">In-App</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="sms">SMS</option>
          </select>
        </div>

        <div className="flex items-end sm:col-span-2">
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="min-h-[46px] inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1F5E4B] px-5 font-semibold text-white hover:bg-[#174839] disabled:opacity-50 dark:bg-emerald-700"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Scheduling...' : 'Add Reminder'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {error}
        </div>
      )}

      <section className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-stone-900 dark:text-white">Your Reminders</h2>
        {loading ? (
          <p className="mt-3 text-sm text-stone-500">{copy.loading}</p>
        ) : reminders.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600 dark:text-slate-400">
            No reminders scheduled yet. Add a medicine or appointment reminder above.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-stone-200 dark:divide-slate-800">
            {reminders.map((rem) => (
              <div key={rem.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-slate-400">
                    <span className="font-semibold uppercase text-stone-900 dark:text-white">{rem.status}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{rem.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{rem.dueAt.replace('T', ' ')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">Retries: {rem.retryCount}</span>
                  </div>
                  <p className="text-base font-bold text-stone-900 dark:text-white">{rem.title}</p>
                  {rem.lastError && (
                    <p className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-red-300">
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{rem.lastError}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {rem.status !== 'acknowledged' && (
                    <button
                      type="button"
                      onClick={() => runAction(() => api.ackReminder(rem.id))}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-lg bg-[#1F5E4B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#174839] dark:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Acknowledge</span>
                    </button>
                  )}
                  {rem.status === 'failed' ? (
                    <button
                      type="button"
                      onClick={() => runAction(() => api.retryReminder(rem.id))}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-amber-500 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Retry Delivery</span>
                    </button>
                  ) : rem.status !== 'acknowledged' ? (
                    <button
                      type="button"
                      onClick={() => runAction(() => api.failReminder(rem.id, 'Simulated delivery timeout'))}
                      className="min-h-[40px] rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Test Failure
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Delete reminder ${rem.title}`}
                    onClick={() => runAction(() => api.deleteReminder(rem.id))}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-stone-300 text-stone-600 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
