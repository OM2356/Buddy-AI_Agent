import React, { useEffect, useState } from 'react';
import { Bell, Home, MessageCircle, ShieldCheck, Settings } from 'lucide-react';
import type { SupportedLanguage, TextSize, ThemeMode, UserProfile } from '../shared/types';
import { api } from './lib/api';
import { getCopy } from './lib/i18n';
import { WebRouterProvider, useWebRouter, type AppRoute } from './lib/router';
import { LandingAuth } from './components/LandingAuth';
import { DashboardPage } from './components/DashboardPage';
import { CompanionPage } from './components/CompanionPage';
import { ScamShieldPage } from './components/ScamShieldPage';
import { CheckinPage } from './components/CheckinPage';
import { LessonsPage } from './components/LessonsPage';
import { RemindersPage } from './components/RemindersPage';
import { CareFamilyPage } from './components/CareFamilyPage';
import { SettingsAdminPage } from './components/SettingsAdminPage';

function applyVisualPreferences(textSize: TextSize, highContrast: boolean, theme: ThemeMode) {
  const root = document.documentElement;
  root.classList.remove('text-size-sm', 'text-size-normal', 'text-size-lg', 'text-size-xl');
  root.classList.add(`text-size-${textSize}`);
  root.classList.toggle('high-contrast', highContrast);
  root.classList.toggle('dark', theme === 'dark');
}

function AppShell() {
  const { route, navigate } = useWebRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [language, setLanguage] = useState<SupportedLanguage>(() => {
    const saved = localStorage.getItem('buddy_lang');
    return saved === 'hi' || saved === 'mr' || saved === 'hinglish' ? saved : 'en';
  });
  const [textSize, setTextSize] = useState<TextSize>(() => {
    const saved = localStorage.getItem('buddy_text_size');
    return saved === 'sm' || saved === 'lg' || saved === 'xl' ? saved : 'normal';
  });
  const [highContrast, setHighContrast] = useState(() => localStorage.getItem('buddy_hc') === '1');
  const [theme, setTheme] = useState<ThemeMode>(() =>
    localStorage.getItem('buddy_theme') === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => {
    applyVisualPreferences(textSize, highContrast, theme);
    localStorage.setItem('buddy_lang', language);
    localStorage.setItem('buddy_text_size', textSize);
    localStorage.setItem('buddy_hc', highContrast ? '1' : '0');
    localStorage.setItem('buddy_theme', theme);
  }, [language, textSize, highContrast, theme]);

  const checkSession = React.useCallback(() => {
    setCheckingAuth(true);
    setBootError(null);
    api
      .session()
      .then((res) => {
        setUser(res.user);
        setLanguage(res.user.language);
        setTextSize(res.user.textSize);
        setHighContrast(res.user.highContrast);
        setTheme(res.user.theme);
        if (window.location.pathname === '/') {
          navigate('/dashboard');
        }
      })
      .catch((err: unknown) => {
        const status = (err as { status?: number })?.status;
        if (status === 401) {
          setUser(null);
          if (window.location.pathname !== '/') {
            navigate('/');
          }
          return;
        }
        setBootError(err instanceof Error ? err.message : 'Unable to connect to Buddy Elder AI server.');
      })
      .finally(() => {
        setCheckingAuth(false);
      });
  }, [navigate]);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const copy = getCopy(language);

  async function handleSignOut() {
    await api.logout().catch(() => {});
    setUser(null);
    navigate('/');
  }

  function handleUserUpdated(updated: UserProfile) {
    setUser(updated);
    setLanguage(updated.language);
    setTextSize(updated.textSize);
    setHighContrast(updated.highContrast);
    setTheme(updated.theme);
  }

  function handleGuestLanguage(lang: SupportedLanguage) {
    setLanguage(lang);
    if (user) {
      api
        .updatePreferences({ language: lang })
        .then((res) => setUser(res.user))
        .catch(() => {});
    }
  }

  function renderView() {
    if (checkingAuth) {
      return (
        <div className="py-16 text-center text-base font-medium text-stone-600 dark:text-slate-300">
          {copy.loading}
        </div>
      );
    }

    if (bootError) {
      return (
        <div
          role="alert"
          className="mx-auto my-12 max-w-lg space-y-4 rounded-2xl border border-red-300 bg-white p-6 text-center dark:border-red-800 dark:bg-slate-900"
        >
          <h1 className="text-xl font-bold text-stone-900 dark:text-white">Connection Issue</h1>
          <p className="text-base text-stone-700 dark:text-slate-300">{bootError}</p>
          <button
            type="button"
            onClick={checkSession}
            className="min-h-[46px] rounded-xl bg-[#1F5E4B] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#174839]"
          >
            {copy.retry}
          </button>
        </div>
      );
    }

    if (!user) {
      return (
        <LandingAuth
          language={language}
          textSize={textSize}
          highContrast={highContrast}
          theme={theme}
          onChangeLanguage={handleGuestLanguage}
          onChangeTextSize={setTextSize}
          onToggleContrast={() => setHighContrast((v) => !v)}
          onToggleTheme={() => setTheme((v) => (v === 'dark' ? 'light' : 'dark'))}
          onAuthSuccess={(authed) => {
            handleUserUpdated(authed);
            navigate('/dashboard');
          }}
        />
      );
    }

    switch (route) {
      case '/companion':
        return <CompanionPage user={user} language={language} onChangeLanguage={handleGuestLanguage} />;
      case '/scam-shield':
        return <ScamShieldPage language={language} />;
      case '/check-in':
        return <CheckinPage language={language} />;
      case '/lessons':
        return <LessonsPage language={language} />;
      case '/reminders':
        return <RemindersPage language={language} />;
      case '/permissions':
        return <CareFamilyPage user={user} initialTab="permissions" />;
      case '/caregiver':
        return <CareFamilyPage user={user} initialTab="caregiver" />;
      case '/messaging':
        return <CareFamilyPage user={user} initialTab="messaging" />;
      case '/settings':
        return (
          <SettingsAdminPage
            user={user}
            mode="settings"
            onUserUpdated={handleUserUpdated}
            onDeletedAccount={() => {
              setUser(null);
              navigate('/');
            }}
          />
        );
      case '/admin':
        return (
          <SettingsAdminPage
            user={user}
            mode="admin"
            onUserUpdated={handleUserUpdated}
            onDeletedAccount={() => {
              setUser(null);
              navigate('/');
            }}
          />
        );
      case '/dashboard':
      default:
        return <DashboardPage user={user} onNavigate={navigate} />;
    }
  }

  const navItems: Array<{ route: AppRoute; label: string }> = [
    { route: '/dashboard', label: copy.navHome },
    { route: '/companion', label: copy.navCompanion },
    { route: '/scam-shield', label: copy.navScam },
    { route: '/settings', label: copy.navCare },
  ];

  return (
    <div className="min-h-screen bg-[#f7f5f0] text-stone-900 dark:bg-[#0e1412] dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#1F5E4B] focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to main content
      </a>

      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => navigate(user ? '/dashboard' : '/')}
            className="text-lg font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0 dark:text-white"
          >
            {copy.brand}
          </button>

          {user && (
            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-semibold">
              {navItems.map((item) => (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => navigate(item.route)}
                  className={`whitespace-nowrap shrink-0 transition-colors ${
                    route === item.route
                      ? 'text-[#1F5E4B] underline underline-offset-4 dark:text-emerald-400'
                      : 'text-stone-700 hover:text-stone-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-4 py-1.5 text-sm font-semibold text-stone-900 hover:bg-stone-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
              >
                {copy.signOut}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => document.getElementById('auth-email')?.focus()}
                className="min-h-[40px] rounded-lg bg-[#1F5E4B] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#174839] whitespace-nowrap dark:bg-emerald-700"
              >
                {copy.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 pt-6 pb-20 sm:px-6 md:pb-10">
        {renderView()}
      </main>

      {/* Mobile Bottom Nav (< 768px, under 15% viewport height cap) */}
      {user && (
        <nav
          aria-label="Mobile quick navigation"
          className="fixed bottom-0 left-0 right-0 z-30 grid h-14 grid-cols-5 border-t border-stone-200 bg-white/95 backdrop-blur-sm md:hidden dark:border-slate-800 dark:bg-slate-950/95"
        >
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Home</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/companion')}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span>Ask</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/scam-shield')}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Scam</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/reminders')}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span>Alerts</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      )}
    </div>
  );
}

export default function App() {
  return (
    <WebRouterProvider>
      <AppShell />
    </WebRouterProvider>
  );
}
