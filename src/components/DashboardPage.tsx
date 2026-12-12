import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarHeart,
  MessageCircle,
  Phone,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { DailyCheckin, ReminderItem, UserProfile } from '../../shared/types';
import { api } from '../lib/api';
import { getCopy } from '../lib/i18n';
import type { AppRoute } from '../lib/router';

interface DashboardPageProps {
  user: UserProfile;
  onNavigate: (route: AppRoute) => void;
}

export function DashboardPage({ user, onNavigate }: DashboardPageProps) {
  const copy = getCopy(user.language);
  const [todayCheckin, setTodayCheckin] = useState<DailyCheckin | null>(null);
  const [pendingReminders, setPendingReminders] = useState<ReminderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [bridgeImgFailed, setBridgeImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadSummary() {
      try {
        const [checkinsRes, remindersRes] = await Promise.all([api.listCheckins(), api.listReminders()]);
        if (!active) return;
        const today = new Date().toISOString().slice(0, 10);
        setTodayCheckin(checkinsRes.checkins.find((c) => c.checkinDate === today) || null);
        setPendingReminders(remindersRes.reminders.filter((r) => r.status !== 'acknowledged'));
      } catch {
        // non-blocking dashboard summary
      } finally {
        if (active) setLoading(false);
      }
    }
    loadSummary();
    return () => {
      active = false;
    };
  }, []);

  const tiles: Array<{
    route: AppRoute;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      route: '/companion',
      title: copy.tileCompanionTitle,
      desc: copy.tileCompanionDesc,
      icon: MessageCircle,
    },
    {
      route: '/scam-shield',
      title: copy.tileScamTitle,
      desc: copy.tileScamDesc,
      icon: ShieldAlert,
    },
    {
      route: '/check-in',
      title: copy.tileCheckinTitle,
      desc: copy.tileCheckinDesc,
      icon: CalendarHeart,
    },
    {
      route: '/lessons',
      title: copy.tileLessonsTitle,
      desc: copy.tileLessonsDesc,
      icon: BookOpen,
    },
    {
      route: '/reminders',
      title: copy.tileRemindersTitle,
      desc: copy.tileRemindersDesc,
      icon: Bell,
    },
    {
      route: user.role === 'caregiver' ? '/caregiver' : '/permissions',
      title: user.role === 'caregiver' ? 'Caregiver Portal' : copy.tileFamilyTitle,
      desc:
        user.role === 'caregiver'
          ? 'Link with a senior invite code, view filtered summaries, and resolve alerts.'
          : copy.tileFamilyDesc,
      icon: Users,
    },
    {
      route: '/messaging',
      title: copy.tileMessagingTitle,
      desc: copy.tileMessagingDesc,
      icon: Phone,
    },
    {
      route: '/settings',
      title: copy.tileSettingsTitle,
      desc: copy.tileSettingsDesc,
      icon: Settings,
    },
  ];

  return (
    <div className="space-y-8 pb-12">
      {/* Greeting & Quick Status */}
      <section className="hc-surface grid grid-cols-1 items-center gap-6 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-stone-600 dark:text-slate-400">
            <span className="capitalize">{user.role} account</span>
            <span aria-hidden="true">·</span>
            <span>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl dark:text-white">
            {copy.dashboardGreeting}, {user.displayName}
          </h1>
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/companion')}
              className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#1F5E4B] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#174839] dark:bg-emerald-700 dark:hover:bg-emerald-600"
            >
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
              <span>{copy.tileCompanionTitle}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/scam-shield')}
              className="min-h-[46px] inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-5 py-2.5 text-base font-semibold text-stone-900 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
            >
              <ShieldCheck className="h-5 w-5 text-[#1F5E4B] dark:text-emerald-400" aria-hidden="true" />
              <span>{copy.tileScamTitle}</span>
            </button>
          </div>
          {!loading && (
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm text-stone-700 dark:text-slate-300">
              <span>
                Today&apos;s Check-In:{' '}
                <strong className="font-semibold">
                  {todayCheckin ? `Logged (Mood ${todayCheckin.mood}/5)` : 'Not logged yet'}
                </strong>
              </span>
              <span className="font-mono">
                Open Reminders: <strong>{pendingReminders.length}</strong>
              </span>
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50 lg:col-span-4 dark:border-slate-800 dark:bg-slate-950">
          {!bridgeImgFailed ? (
            <img
              src="/src/assets/images/buddy_family_bridge_1797055414879.jpg"
              alt="Peaceful desk with smartphone showing a safety shield checkmark"
              referrerPolicy="no-referrer"
              onError={() => setBridgeImgFailed(true)}
              className="h-44 w-full object-cover"
            />
          ) : (
            <div className="flex h-44 items-center justify-center p-4 text-center text-sm text-stone-600 dark:text-slate-400">
              Safe digital habits every day
            </div>
          )}
        </div>
      </section>

      {/* Main Feature Tiles */}
      <section aria-label="All tools" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.route}
              type="button"
              onClick={() => onNavigate(tile.route)}
              className="hc-surface group flex min-h-[156px] flex-col items-start justify-between rounded-2xl border border-stone-200 bg-white p-6 text-left transition-colors hover:border-[#1F5E4B] hover:bg-stone-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-500 dark:hover:bg-slate-800/80"
            >
              <Icon className="h-7 w-7 text-[#1F5E4B] dark:text-emerald-400" aria-hidden="true" />
              <div className="mt-4 space-y-1.5">
                <h2 className="text-lg font-bold text-stone-900 group-hover:text-[#1F5E4B] dark:text-white dark:group-hover:text-emerald-300">
                  {tile.title}
                </h2>
                <p className="text-sm leading-relaxed text-stone-600 dark:text-slate-300">{tile.desc}</p>
              </div>
            </button>
          );
        })}
      </section>

      {user.role !== 'senior' && (
        <section className="hc-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-base font-bold text-stone-900 dark:text-white">Administration &amp; Messaging Review</h2>
            <p className="text-sm text-stone-600 dark:text-slate-300">
              Verify admin passcode, manage user roles, review feedback, or confirm HELLO channel codes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="min-h-[44px] rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-900 hover:bg-stone-100 whitespace-nowrap dark:border-slate-700 dark:text-white dark:hover:bg-slate-800"
          >
            Open Admin Portal
          </button>
        </section>
      )}
    </div>
  );
}
