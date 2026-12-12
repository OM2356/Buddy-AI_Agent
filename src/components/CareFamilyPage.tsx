import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, PauseCircle, Shield, Users } from 'lucide-react';
import type {
  CaregiverLinkView,
  CaregiverSeniorSummary,
  MessagingChannelItem,
  PermissionLevel,
  UserProfile,
} from '../../shared/types';
import { ApiClientError, api } from '../lib/api';

export function CareFamilyPage({
  user,
  initialTab,
}: {
  user: UserProfile;
  initialTab: 'permissions' | 'caregiver' | 'messaging';
}) {
  const [tab, setTab] = useState<'permissions' | 'caregiver' | 'messaging'>(initialTab);
  const [links, setLinks] = useState<CaregiverLinkView[]>([]);
  const [generatedInvite, setGeneratedInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemLevel, setRedeemLevel] = useState<PermissionLevel>('balanced');
  const [selectedSeniorId, setSelectedSeniorId] = useState<string | null>(null);
  const [seniorSummary, setSeniorSummary] = useState<CaregiverSeniorSummary | null>(null);

  // Messaging onboarding
  const [channels, setChannels] = useState<MessagingChannelItem[]>([]);
  const [buddyNumber, setBuddyNumber] = useState<string | null>(null);
  const [msgChannel, setMsgChannel] = useState<'whatsapp' | 'sms'>('whatsapp');
  const [phoneE164, setPhoneE164] = useState('+91');
  const [ownedBySenior, setOwnedBySenior] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  async function loadAll() {
    setLoading(true);
    try {
      const [linksRes, msgRes] = await Promise.all([api.listLinks(), api.listMessagingChannels()]);
      setLinks(linksRes.links);
      setChannels(msgRes.channels);
      setBuddyNumber(msgRes.buddyNumber);
      const firstSeniorLink = linksRes.links.find(
        (l) => l.caregiverId === user.id && l.status === 'active'
      );
      if (firstSeniorLink) {
        setSelectedSeniorId((prev) => prev || firstSeniorLink.seniorId);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load family & messaging settings.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [user.id]);

  useEffect(() => {
    if (!selectedSeniorId || user.role === 'senior') {
      setSeniorSummary(null);
      return;
    }
    api
      .getSeniorSummary(selectedSeniorId)
      .then((res) => setSeniorSummary(res.summary))
      .catch((err) => {
        setSeniorSummary(null);
        setError(err instanceof ApiClientError ? err.message : 'Cannot view senior summary.');
      });
  }, [selectedSeniorId, user.role, links]);

  async function handleGenerateInvite() {
    setError(null);
    setNotice(null);
    try {
      const res = await api.createInvite();
      setGeneratedInvite({ code: res.code, expiresAt: res.expiresAt });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not create invite code.');
    }
  }

  async function handleRedeem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.redeemInvite({ code: redeemCode, permissionLevel: redeemLevel });
      setRedeemCode('');
      setNotice('Caregiver link activated!');
      await loadAll();
      setSelectedSeniorId(res.seniorId);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Invalid invite code.');
    }
  }

  async function handleUpdateLink(id: string, body: { permissionLevel?: PermissionLevel; status?: 'active' | 'revoked' }) {
    setError(null);
    try {
      await api.updateLink(id, body);
      await loadAll();
      setNotice(body.status === 'revoked' ? 'Caregiver access revoked immediately.' : 'Permission level updated.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update permission.');
    }
  }

  async function handleMessagingOnboard(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!ownedBySenior) {
      setError('You must confirm this phone number is owned directly by the senior.');
      return;
    }
    try {
      const res = await api.onboardMessaging({
        channel: msgChannel,
        phoneE164: phoneE164.trim(),
        ownedBySenior: true,
      });
      setNotice(
        `Pending HELLO verification! From the senior’s own phone (${res.channel.phoneE164}), send "${res.channel.helloToken}" to verify.`
      );
      setOwnedBySenior(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to start messaging onboarding.');
    }
  }

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl dark:text-white">
            Family Permissions &amp; Messaging
          </h1>
          <p className="mt-1 text-base text-stone-600 dark:text-slate-300">
            Seniors stay in full control of what caregivers see and how messaging numbers are verified.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl bg-stone-200/70 p-1 dark:bg-slate-800" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'permissions'}
            onClick={() => setTab('permissions')}
            className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold whitespace-nowrap ${
              tab === 'permissions'
                ? 'bg-white text-stone-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-stone-700 dark:text-slate-300'
            }`}
          >
            Permissions
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'caregiver'}
            onClick={() => setTab('caregiver')}
            className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold whitespace-nowrap ${
              tab === 'caregiver'
                ? 'bg-white text-stone-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-stone-700 dark:text-slate-300'
            }`}
          >
            Caregiver Portal
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'messaging'}
            onClick={() => setTab('messaging')}
            className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold whitespace-nowrap ${
              tab === 'messaging'
                ? 'bg-white text-stone-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-stone-700 dark:text-slate-300'
            }`}
          >
            WhatsApp &amp; SMS
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {error}
        </div>
      )}

      {tab === 'permissions' && (
        <div className="space-y-6">
          {user.role !== 'caregiver' && (
            <section className="hc-surface space-y-4 rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-lg font-bold text-stone-900 dark:text-white">Invite a Family Caregiver</h2>
              <p className="text-sm text-stone-600 dark:text-slate-300">
                Generate a one-time 24-hour invite code and share it with a trusted family member.
              </p>
              <button
                type="button"
                onClick={handleGenerateInvite}
                className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#1F5E4B] px-5 font-semibold text-white hover:bg-[#174839] dark:bg-emerald-700"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>Generate Invite Code</span>
              </button>
              {generatedInvite && (
                <div className="rounded-xl border border-stone-300 bg-stone-50 p-4 dark:border-slate-700 dark:bg-slate-950">
                  <div className="text-xs font-semibold text-stone-600 dark:text-slate-400">Share this code:</div>
                  <div className="mt-1 font-mono text-2xl font-bold tracking-wider text-stone-900 dark:text-white">
                    {generatedInvite.code}
                  </div>
                </div>
              )}
            </section>
          )}

          <section className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-stone-900 dark:text-white">Linked Caregivers &amp; Access Levels</h2>
            <p className="mt-1 text-sm text-stone-600 dark:text-slate-300">
              Minimal shows counts only · Balanced shows mood &amp; scam risk levels · Full shows notes, reminders, and alerts.
            </p>
            {loading ? (
              <p className="mt-4 text-sm text-stone-500">Loading...</p>
            ) : links.length === 0 ? (
              <p className="mt-4 text-sm text-stone-600 dark:text-slate-400">No caregiver links yet.</p>
            ) : (
              <div className="mt-4 divide-y divide-stone-200 dark:divide-slate-800">
                {links.map((link) => (
                  <div key={link.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-base font-bold text-stone-900 dark:text-white">
                        {link.seniorId === user.id ? link.caregiverName : link.seniorName}
                      </p>
                      <p className="text-xs text-stone-600 dark:text-slate-400">
                        {link.seniorId === user.id ? link.caregiverEmail : link.seniorEmail} · Status:{' '}
                        <strong className="uppercase">{link.status}</strong>
                      </p>
                    </div>

                    {link.seniorId === user.id && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor={`perm-${link.id}`} className="sr-only">
                          Permission level
                        </label>
                        <select
                          id={`perm-${link.id}`}
                          value={link.permissionLevel}
                          disabled={link.status === 'revoked'}
                          onChange={(e) =>
                            handleUpdateLink(link.id, { permissionLevel: e.target.value as PermissionLevel })
                          }
                          className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        >
                          <option value="minimal">Minimal</option>
                          <option value="balanced">Balanced</option>
                          <option value="full">Full</option>
                        </select>
                        {link.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() => handleUpdateLink(link.id, { status: 'revoked' })}
                            className="min-h-[40px] rounded-lg border border-red-300 px-3 text-sm font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300"
                          >
                            Revoke Access
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleUpdateLink(link.id, { status: 'active' })}
                            className="min-h-[40px] rounded-lg border border-stone-300 px-3 text-sm font-semibold text-stone-800 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200"
                          >
                            Restore
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'caregiver' && (
        <div className="space-y-6">
          {user.role !== 'senior' ? (
            <form
              onSubmit={handleRedeem}
              className="hc-surface grid grid-cols-1 gap-4 rounded-2xl border border-stone-200 bg-white p-6 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <label htmlFor="invite-code" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
                  Senior Invite Code
                </label>
                <input
                  id="invite-code"
                  type="text"
                  required
                  value={redeemCode}
                  onChange={(e) => setRedeemCode(e.target.value)}
                  placeholder="BUDDY-XXXXXX"
                  className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-4 font-mono text-base uppercase text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="redeem-level" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
                  Requested Access
                </label>
                <select
                  id="redeem-level"
                  value={redeemLevel}
                  onChange={(e) => setRedeemLevel(e.target.value as PermissionLevel)}
                  className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="minimal">Minimal</option>
                  <option value="balanced">Balanced</option>
                  <option value="full">Full</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="min-h-[46px] inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1F5E4B] px-5 font-semibold text-white hover:bg-[#174839] dark:bg-emerald-700"
                >
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span>Link Senior</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              You are signed in with a Senior account. Use the Permissions tab to share an invite code with your caregiver.
            </div>
          )}

          {seniorSummary && (
            <section className="hc-surface space-y-5 rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="text-xl font-bold text-stone-900 dark:text-white">
                    {seniorSummary.senior.displayName}
                  </h2>
                  <p className="text-sm text-stone-600 dark:text-slate-400">
                    Permission level: <strong className="uppercase">{seniorSummary.permissionLevel}</strong>
                  </p>
                </div>
                <div className="flex gap-4 font-mono text-sm">
                  <span>Check-ins: {seniorSummary.recentCheckinsCount}</span>
                  <span>High-Risk Scams: {seniorSummary.highRiskScamsCount}</span>
                </div>
              </div>

              {seniorSummary.permissionLevel === 'minimal' ? (
                <p className="text-sm text-stone-600 dark:text-slate-300">
                  Minimal permission is active: only summary activity counts are shared.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <h3 className="text-sm font-bold text-stone-800 dark:text-slate-200">Latest Wellness Check-In</h3>
                    {seniorSummary.latestCheckin ? (
                      <div className="mt-2 space-y-1 text-sm text-stone-700 dark:text-slate-300">
                        <p className="font-mono">Date: {seniorSummary.latestCheckin.checkinDate}</p>
                        <p className="font-mono">
                          Mood {seniorSummary.latestCheckin.mood}/5 · Energy {seniorSummary.latestCheckin.energy}/5
                        </p>
                        {seniorSummary.latestCheckin.note && <p>Note: {seniorSummary.latestCheckin.note}</p>}
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-stone-500">No recent check-ins.</p>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-stone-800 dark:text-slate-200">Safety Alerts</h3>
                    {seniorSummary.alerts && seniorSummary.alerts.length > 0 ? (
                      <ul className="mt-2 space-y-2">
                        {seniorSummary.alerts.map((alert) => (
                          <li key={alert.id} className="flex items-center justify-between gap-2 text-sm">
                            <span className={alert.resolved ? 'line-through opacity-60' : 'font-medium'}>
                              {alert.summary}
                            </span>
                            {!alert.resolved && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.resolveAlert(alert.id);
                                  const refreshed = await api.getSeniorSummary(seniorSummary.senior.id);
                                  setSeniorSummary(refreshed.summary);
                                }}
                                className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-semibold hover:bg-stone-100 dark:border-slate-700"
                              >
                                Resolve
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-stone-500">No open safety alerts.</p>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {tab === 'messaging' && (
        <div className="space-y-6">
          <form
            onSubmit={handleMessagingOnboard}
            className="hc-surface space-y-4 rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-[#1F5E4B] dark:text-emerald-400" aria-hidden="true" />
              <h2 className="text-lg font-bold text-stone-900 dark:text-white">
                Senior-Owned Phone Onboarding (HELLO Verification)
              </h2>
            </div>
            <p className="text-sm text-stone-600 dark:text-slate-300">
              For safety against impersonation, the verification message must be sent directly from the senior&apos;s own
              phone number. Browser sessions cannot mark a number as backend_verified.
              {buddyNumber ? ` Official Buddy number: ${buddyNumber}` : ''}
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="msg-chan" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
                  Channel
                </label>
                <select
                  id="msg-chan"
                  value={msgChannel}
                  onChange={(e) => setMsgChannel(e.target.value as 'whatsapp' | 'sms')}
                  className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="whatsapp">WhatsApp</option>
                  <option value="sms">SMS</option>
                </select>
              </div>
              <div>
                <label htmlFor="msg-phone" className="mb-1.5 block text-sm font-semibold text-stone-800 dark:text-slate-200">
                  Senior&apos;s Phone Number (E.164)
                </label>
                <input
                  id="msg-phone"
                  type="tel"
                  required
                  value={phoneE164}
                  onChange={(e) => setPhoneE164(e.target.value)}
                  placeholder="+919876543210"
                  className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-4 font-mono text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <label className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-xl border border-stone-300 p-3.5 dark:border-slate-700">
              <input
                type="checkbox"
                checked={ownedBySenior}
                onChange={(e) => setOwnedBySenior(e.target.checked)}
                className="h-5 w-5 accent-[#1F5E4B]"
              />
              <span className="text-sm font-medium text-stone-900 dark:text-white">
                I confirm this phone belongs directly to the senior and the senior will send the HELLO code from this device.
              </span>
            </label>

            <button
              type="submit"
              className="min-h-[46px] rounded-xl bg-[#1F5E4B] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#174839] dark:bg-emerald-700"
            >
              Generate HELLO Code
            </button>
          </form>

          <section className="hc-surface rounded-2xl border border-stone-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-stone-900 dark:text-white">Registered Channels</h2>
            {channels.length === 0 ? (
              <p className="mt-3 text-sm text-stone-600 dark:text-slate-400">No messaging channels registered yet.</p>
            ) : (
              <div className="mt-4 divide-y divide-stone-200 dark:divide-slate-800">
                {channels.map((ch) => (
                  <div key={ch.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-mono text-base font-bold text-stone-900 dark:text-white">
                        {ch.channel.toUpperCase()} · {ch.phoneE164}
                      </p>
                      <p className="font-mono text-xs text-stone-600 dark:text-slate-400">
                        HELLO code: <strong>{ch.helloToken}</strong> · Status: <strong>{ch.status}</strong>
                      </p>
                    </div>
                    {ch.status !== 'paused' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.pauseMessaging(ch.id);
                          await loadAll();
                        }}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200"
                      >
                        <PauseCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Pause Channel</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
