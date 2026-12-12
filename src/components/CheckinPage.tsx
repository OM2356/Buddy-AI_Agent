import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { DailyCheckin, SupportedLanguage } from '../../shared/types';
import { ApiClientError, api } from '../lib/api';
import { getCopy } from '../lib/i18n';

export function CheckinPage({ language }: { language: SupportedLanguage }) {
  const copy = getCopy(language);
  const [mood, setMood] = useState(4);
  const [energy, setEnergy] = useState(4);
  const [painLevel, setPainLevel] = useState(1);
  const [hydrationOk, setHydrationOk] = useState(true);
  const [medsTaken, setMedsTaken] = useState(true);
  const [note, setNote] = useState('');
  const [checkins, setCheckins] = useState<DailyCheckin[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .listCheckins()
      .then((res) => {
        if (!active) return;
        setCheckins(res.checkins);
        const today = new Date().toISOString().slice(0, 10);
        const existing = res.checkins.find((c) => c.checkinDate === today);
        if (existing) {
          setMood(existing.mood);
          setEnergy(existing.energy);
          setPainLevel(existing.painLevel);
          setHydrationOk(existing.hydrationOk);
          setMedsTaken(existing.medsTaken);
          setNote(existing.note);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.submitCheckin({ mood, energy, painLevel, hydrationOk, medsTaken, note });
      setNotice(
        res.deduplicated
          ? 'Updated today’s check-in (same-day record updated cleanly without creating a duplicate).'
          : 'Today’s daily check-in saved!'
      );
      const list = await api.listCheckins();
      setCheckins(list.checkins);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to save check-in.');
    } finally {
      setSaving(false);
    }
  }

  function renderScale(label: string, value: number, onChange: (v: number) => void, lowLabel: string, highLabel: string) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm font-semibold text-stone-800 dark:text-slate-200">
          <span>{label}</span>
          <span className="font-mono text-stone-600 dark:text-slate-400">
            {value} / 5 ({lowLabel} to {highLabel})
          </span>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              aria-pressed={value === n}
              className={`min-h-[44px] rounded-xl border font-mono text-base font-bold transition-colors ${
                value === n
                  ? 'border-[#1F5E4B] bg-[#1F5E4B] text-white dark:border-emerald-500 dark:bg-emerald-700'
                  : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl dark:text-white">{copy.tileCheckinTitle}</h1>
        <p className="mt-1 text-base text-stone-600 dark:text-slate-300">
          Share how you feel today. Submitting again today safely updates today&apos;s entry instead of duplicating it.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="hc-surface space-y-6 rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        {renderScale('Overall Mood', mood, setMood, 'Low', 'Great')}
        {renderScale('Energy Level', energy, setEnergy, 'Tired', 'Energetic')}
        {renderScale('Discomfort / Pain', painLevel, setPainLevel, 'None', 'High')}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-stone-300 p-3.5 dark:border-slate-700">
            <input
              type="checkbox"
              checked={hydrationOk}
              onChange={(e) => setHydrationOk(e.target.checked)}
              className="h-5 w-5 accent-[#1F5E4B]"
            />
            <span className="text-base font-medium text-stone-900 dark:text-white">Drinking enough water today</span>
          </label>
          <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-stone-300 p-3.5 dark:border-slate-700">
            <input
              type="checkbox"
              checked={medsTaken}
              onChange={(e) => setMedsTaken(e.target.checked)}
              className="h-5 w-5 accent-[#1F5E4B]"
            />
            <span className="text-base font-medium text-stone-900 dark:text-white">Scheduled medicines taken</span>
          </label>
        </div>

        <div>
          <label htmlFor="checkin-note" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
            Optional Note
          </label>
          <textarea
            id="checkin-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Morning walk felt nice, slept well..."
            className="w-full rounded-xl border border-stone-300 bg-white p-3.5 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>

        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm text-red-900">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="min-h-[48px] rounded-xl bg-[#1F5E4B] px-6 py-3 text-base font-semibold text-white hover:bg-[#174839] disabled:opacity-50 dark:bg-emerald-700"
        >
          {saving ? 'Saving...' : 'Save Today’s Check-In'}
        </button>
      </form>

      <section className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-stone-900 dark:text-white">Check-In History</h2>
        {loading ? (
          <p className="mt-3 text-sm text-stone-500">{copy.loading}</p>
        ) : checkins.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600 dark:text-slate-400">No check-ins yet. Save your first entry above.</p>
        ) : (
          <div className="mt-4 divide-y divide-stone-200 dark:divide-slate-800">
            {checkins.map((c) => (
              <div key={c.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="font-mono text-sm font-semibold text-stone-900 dark:text-white">{c.checkinDate}</div>
                  {c.note && <p className="text-sm text-stone-600 dark:text-slate-300">{c.note}</p>}
                </div>
                <div className="flex flex-wrap gap-3 font-mono text-sm text-stone-700 dark:text-slate-300">
                  <span>Mood {c.mood}/5</span>
                  <span>Energy {c.energy}/5</span>
                  <span>Pain {c.painLevel}/5</span>
                  <span>Meds: {c.medsTaken ? 'Yes' : 'No'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
