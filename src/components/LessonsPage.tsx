import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2 } from 'lucide-react';
import type { LessonItem, SupportedLanguage } from '../../shared/types';
import { ApiClientError, api } from '../lib/api';
import { getCopy } from '../lib/i18n';

export function LessonsPage({ language }: { language: SupportedLanguage }) {
  const copy = getCopy(language);
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingSlug, setSavingSlug] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .listLessons()
      .then((res) => {
        if (active) setLessons(res.lessons);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiClientError ? err.message : 'Unable to load lessons.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function toggleStep(lesson: LessonItem, stepIndex: number) {
    const exists = lesson.completedSteps.includes(stepIndex);
    const nextSteps = exists
      ? lesson.completedSteps.filter((i) => i !== stepIndex)
      : [...lesson.completedSteps, stepIndex].sort((a, b) => a - b);
    const allSteps = lesson.steps[language] || lesson.steps.en;
    const completed = nextSteps.length >= allSteps.length;

    setSavingSlug(lesson.slug);
    try {
      const saved = await api.saveLessonProgress(lesson.slug, {
        completedSteps: nextSteps,
        completed,
      });
      setLessons((prev) =>
        prev.map((item) =>
          item.slug === lesson.slug
            ? {
                ...item,
                completedSteps: saved.completedSteps,
                completed: saved.completed,
                completedAt: saved.completedAt,
              }
            : item
        )
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not save lesson progress.');
    } finally {
      setSavingSlug(null);
    }
  }

  return (
    <div className="space-y-8 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl dark:text-white">{copy.tileLessonsTitle}</h1>
        <p className="mt-1 text-base text-stone-600 dark:text-slate-300">
          Short practical lessons in your selected language. Your progress is saved automatically.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-base text-stone-600 dark:text-slate-400">{copy.loading}</p>
      ) : lessons.length === 0 ? (
        <p className="text-base text-stone-600 dark:text-slate-400">No lessons available.</p>
      ) : (
        <div className="space-y-6">
          {lessons.map((lesson) => {
            const title = lesson.title[language] || lesson.title.en;
            const summary = lesson.summary[language] || lesson.summary.en;
            const steps = lesson.steps[language] || lesson.steps.en;
            return (
              <article
                key={lesson.id}
                className="hc-surface space-y-4 rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-stone-600 dark:text-slate-400">
                      <span>{lesson.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{lesson.durationMin} min</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {lesson.completedSteps.length}/{steps.length} steps
                      </span>
                    </div>
                    <h2 className="text-xl font-bold text-stone-900 dark:text-white">{title}</h2>
                    <p className="text-sm text-stone-600 dark:text-slate-300">{summary}</p>
                  </div>

                  {lesson.completed ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                      <span>Completed</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 dark:text-slate-400">
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                      <span>In Progress</span>
                    </span>
                  )}
                </div>

                <ul className="space-y-2.5 pt-2">
                  {steps.map((stepText, idx) => {
                    const checked = lesson.completedSteps.includes(idx);
                    return (
                      <li key={idx}>
                        <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border border-stone-200 p-3.5 hover:bg-stone-50 dark:border-slate-800 dark:hover:bg-slate-800/60">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={savingSlug === lesson.slug}
                            onChange={() => toggleStep(lesson, idx)}
                            className="mt-1 h-5 w-5 shrink-0 accent-[#1F5E4B]"
                          />
                          <span
                            className={`text-base leading-relaxed ${
                              checked
                                ? 'text-stone-500 line-through dark:text-slate-400'
                                : 'text-stone-900 dark:text-slate-100'
                            }`}
                          >
                            {stepText}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
