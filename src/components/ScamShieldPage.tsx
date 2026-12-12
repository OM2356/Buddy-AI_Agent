import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ScamCheckResult, SupportedLanguage } from '../../shared/types';
import { ApiClientError, api } from '../lib/api';
import { getCopy } from '../lib/i18n';

export function ScamShieldPage({ language }: { language: SupportedLanguage }) {
  const copy = getCopy(language);
  const [channel, setChannel] = useState('whatsapp');
  const [inputText, setInputText] = useState('');
  const [latestResult, setLatestResult] = useState<ScamCheckResult | null>(null);
  const [history, setHistory] = useState<ScamCheckResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .scamHistory()
      .then((res) => {
        if (active) setHistory(res.history);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!inputText.trim()) return;
    setError(null);
    setChecking(true);
    try {
      const res = await api.checkScam({ inputText, channel, language });
      setLatestResult(res.result);
      setHistory((prev) => [res.result, ...prev]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to check message right now.');
    } finally {
      setChecking(false);
    }
  }

  function renderVerdictBadge(level: ScamCheckResult['riskLevel']) {
    if (level === 'RED') {
      return (
        <div className="inline-flex items-center gap-2 font-bold text-red-800 dark:text-red-300">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          <span>RED — High Risk Scam Warning</span>
        </div>
      );
    }
    if (level === 'YELLOW') {
      return (
        <div className="inline-flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          <span>YELLOW — Caution Advised</span>
        </div>
      );
    }
    return (
      <div className="inline-flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
        <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        <span>GREEN — Low Risk</span>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl dark:text-white">{copy.tileScamTitle}</h1>
        <p className="mt-1 text-base text-stone-600 dark:text-slate-300">
          Paste any suspicious SMS, WhatsApp message, link, or phone call summary before clicking or paying.
        </p>
      </div>

      <form
        onSubmit={handleCheck}
        className="hc-surface space-y-5 rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="scam-channel" className="text-sm font-semibold text-stone-800 dark:text-slate-200">
            Where did this come from?
          </label>
          <select
            id="scam-channel"
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="whatsapp">WhatsApp</option>
            <option value="sms">SMS / Text</option>
            <option value="call">Phone Call</option>
            <option value="email">Email</option>
          </select>
        </div>

        <div>
          <label htmlFor="scam-input" className="mb-2 block text-sm font-semibold text-stone-800 dark:text-slate-200">
            Message or Call Description
          </label>
          <textarea
            id="scam-input"
            rows={4}
            required
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Example: Urgent! Your bank KYC is expired. Click bit.ly/kyc-now and share your OTP within 2 hours."
            className="w-full rounded-xl border border-stone-300 bg-white p-4 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">
            {error}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={checking || inputText.trim().length < 3}
            className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-[#1F5E4B] px-6 py-3 text-base font-semibold text-white hover:bg-[#174839] disabled:opacity-50 dark:bg-emerald-700"
          >
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <span>{checking ? 'Checking...' : 'Check Safety Now'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setInputText(
                'Dear customer, your bank account will be blocked in 2 hours. Share OTP or install AnyDesk immediately.'
              )
            }
            className="min-h-[48px] rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Load Sample Warning
          </button>
        </div>
      </form>

      {latestResult && (
        <section
          aria-live="polite"
          className={`hc-surface space-y-4 rounded-2xl border p-6 ${
            latestResult.riskLevel === 'RED'
              ? 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40'
              : latestResult.riskLevel === 'YELLOW'
                ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40'
                : 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {renderVerdictBadge(latestResult.riskLevel)}
            <span className="text-xs font-medium text-stone-700 dark:text-slate-300">
              Source: {latestResult.source === 'gemini' ? 'Gemini AI' : 'Safety Rules (heuristic_fallback)'}
            </span>
          </div>
          <p className="text-lg font-semibold text-stone-900 dark:text-white">{latestResult.summary}</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <h2 className="text-sm font-bold text-stone-800 dark:text-slate-200">What we noticed</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-800 dark:text-slate-200">
                {latestResult.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="text-sm font-bold text-stone-800 dark:text-slate-200">Recommended next steps</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-800 dark:text-slate-200">
                {latestResult.nextSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      <section className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-stone-900 dark:text-white">Recent Scam Checks</h2>
        {loading ? (
          <p className="mt-3 text-sm text-stone-500">{copy.loading}</p>
        ) : history.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600 dark:text-slate-400">No scam checks recorded yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-stone-200 dark:divide-slate-800">
            {history.map((item) => (
              <div key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-slate-400">
                    <span className="font-bold text-stone-900 dark:text-white">{item.riskLevel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase">{item.channel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.source}</span>
                  </div>
                  <p className="text-sm font-medium text-stone-800 dark:text-slate-200">{item.summary}</p>
                </div>
                <span className="font-mono text-xs text-stone-500 dark:text-slate-400">
                  {new Date(item.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
