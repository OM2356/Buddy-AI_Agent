import React, { useState } from 'react';
import { ShieldCheck, MessageCircle, HeartHandshake, BookOpen, ArrowRight, Eye, Sun, Moon } from 'lucide-react';
import type { SupportedLanguage, TextSize, ThemeMode, UserProfile } from '../../shared/types';
import { ApiClientError, api } from '../lib/api';
import { LANGUAGE_LABELS, getCopy } from '../lib/i18n';

interface LandingAuthProps {
  language: SupportedLanguage;
  textSize: TextSize;
  highContrast: boolean;
  theme: ThemeMode;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  onChangeTextSize: (size: TextSize) => void;
  onToggleContrast: () => void;
  onToggleTheme: () => void;
  onAuthSuccess: (user: UserProfile) => void;
}

export function LandingAuth({
  language,
  textSize,
  highContrast,
  theme,
  onChangeLanguage,
  onChangeTextSize,
  onToggleContrast,
  onToggleTheme,
  onAuthSuccess,
}: LandingAuthProps) {
  const copy = getCopy(language);
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [role, setRole] = useState<'senior' | 'caregiver'>('senior');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        const data = await api.register({
          email,
          password,
          displayName,
          role,
          language,
        });
        onAuthSuccess(data.user);
      } else {
        const data = await api.login({ email, password });
        onAuthSuccess(data.user);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-12 pb-12">
      {/* Quick comfort bar below header */}
      <section
        aria-label="Comfort and language controls"
        className="hc-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-stone-700 dark:text-slate-300">{copy.languageLabel}:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Language selection">
            {LANGUAGE_LABELS.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => onChangeLanguage(item.code)}
                className={`min-h-[40px] rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  language === item.code
                    ? 'bg-[#1F5E4B] text-white dark:bg-emerald-700'
                    : 'bg-stone-100 text-stone-800 hover:bg-stone-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Text size">
            {(['sm', 'normal', 'lg', 'xl'] as TextSize[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => onChangeTextSize(sz)}
                aria-label={`Text size ${sz}`}
                className={`min-h-[40px] min-w-[40px] rounded-lg px-2.5 text-sm font-semibold uppercase whitespace-nowrap transition-colors ${
                  textSize === sz
                    ? 'bg-[#1F5E4B] text-white dark:bg-emerald-700'
                    : 'bg-stone-100 text-stone-800 hover:bg-stone-200 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {sz === 'normal' ? 'M' : sz.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onToggleContrast}
            aria-pressed={highContrast}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-sm font-medium whitespace-nowrap ${
              highContrast
                ? 'border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-black'
                : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            <span>Contrast</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-800 hover:bg-stone-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </section>

      {/* Main Hero + Auth Split */}
      <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-6 lg:col-span-7">
          <div className="space-y-4">
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-stone-900 sm:text-4xl lg:text-5xl dark:text-white">
              {copy.heroTitle}
            </h1>
            <p className="max-w-2xl text-lg leading-relaxed text-stone-700 dark:text-slate-300">
              {copy.heroSubtitle}
            </p>
          </div>

          <div className="hc-surface overflow-hidden rounded-2xl border border-stone-200 bg-stone-100 dark:border-slate-800 dark:bg-slate-900">
            {!heroImgFailed ? (
              <img
                src="/src/assets/images/buddy_hero_companion_1797055415214.jpg"
                alt="Older couple smiling while reading an accessible tablet together at home"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-64 w-full object-cover sm:h-80"
              />
            ) : (
              <div className="flex h-64 flex-col items-center justify-center gap-3 p-8 text-center sm:h-80">
                <ShieldCheck className="h-12 w-12 text-[#1F5E4B] dark:text-emerald-400" aria-hidden="true" />
                <p className="text-lg font-semibold text-stone-800 dark:text-slate-200">
                  Trusted daily companion &amp; scam protection
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Auth Card */}
        <div className="hc-surface flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-6">
            <div className="flex rounded-xl bg-stone-100 p-1 dark:bg-slate-800" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`min-h-[44px] flex-1 rounded-lg px-4 text-base font-semibold transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-stone-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-stone-700 hover:text-stone-900 dark:text-slate-300'
                }`}
              >
                {copy.createAccount}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-[44px] flex-1 rounded-lg px-4 text-base font-semibold transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-stone-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-stone-700 hover:text-stone-900 dark:text-slate-300'
                }`}
              >
                {copy.signIn}
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <span className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
                      I am signing up as
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('senior')}
                        className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                          role === 'senior'
                            ? 'border-[#1F5E4B] bg-[#1F5E4B]/10 text-[#1F5E4B] dark:border-emerald-500 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'border-stone-300 text-stone-700 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        Senior / Elder
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('caregiver')}
                        className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                          role === 'caregiver'
                            ? 'border-[#1F5E4B] bg-[#1F5E4B]/10 text-[#1F5E4B] dark:border-emerald-500 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'border-stone-300 text-stone-700 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        Family Caregiver
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="auth-display-name"
                      className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200"
                    >
                      Your Full Name
                    </label>
                    <input
                      id="auth-display-name"
                      type="text"
                      required
                      minLength={2}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Asha Deshmukh"
                      className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-4 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200"
                >
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-4 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200"
                >
                  Password {mode === 'register' ? '(at least 8 characters)' : ''}
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-4 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[48px] inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1F5E4B] px-5 py-3 text-base font-semibold text-white hover:bg-[#174839] disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
              >
                <span>{submitting ? copy.loading : mode === 'register' ? copy.createAccount : copy.signIn}</span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </form>
          </div>

          <p className="mt-6 border-t border-stone-200 pt-4 text-sm text-stone-600 dark:border-slate-800 dark:text-slate-400">
            Buddy never asks for OTPs, banking PINs, or remote screen-sharing permissions.
          </p>
        </div>
      </section>

      {/* 4 Core Pillars */}
      <section aria-label="Core capabilities" className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <div className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <MessageCircle className="mb-3 h-7 w-7 text-[#1F5E4B] dark:text-emerald-400" aria-hidden="true" />
          <h2 className="text-lg font-bold text-stone-900 dark:text-white">{copy.tileCompanionTitle}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-slate-300">
            {copy.tileCompanionDesc}
          </p>
        </div>
        <div className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <ShieldCheck className="mb-3 h-7 w-7 text-[#1F5E4B] dark:text-emerald-400" aria-hidden="true" />
          <h2 className="text-lg font-bold text-stone-900 dark:text-white">{copy.tileScamTitle}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-slate-300">
            {copy.tileScamDesc}
          </p>
        </div>
        <div className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <BookOpen className="mb-3 h-7 w-7 text-[#1F5E4B] dark:text-emerald-400" aria-hidden="true" />
          <h2 className="text-lg font-bold text-stone-900 dark:text-white">{copy.tileLessonsTitle}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-slate-300">
            {copy.tileLessonsDesc}
          </p>
        </div>
        <div className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <HeartHandshake className="mb-3 h-7 w-7 text-[#1F5E4B] dark:text-emerald-400" aria-hidden="true" />
          <h2 className="text-lg font-bold text-stone-900 dark:text-white">{copy.tileFamilyTitle}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-slate-300">
            {copy.tileFamilyDesc}
          </p>
        </div>
      </section>
    </div>
  );
}
