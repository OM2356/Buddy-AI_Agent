import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Plus, RefreshCw, Send, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { AiConversation, AiMessage, SupportedLanguage, UserProfile } from '../../shared/types';
import { ApiClientError, api } from '../lib/api';
import { LANGUAGE_LABELS, getCopy } from '../lib/i18n';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const VOICE_LANG_MAP: Record<SupportedLanguage, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  hinglish: 'en-IN',
};

const QUICK_PROMPTS: Record<SupportedLanguage, string[]> = {
  en: ['How do I send a WhatsApp photo?', 'How can I make text larger on my phone?'],
  hi: ['व्हाट्सएप पर फोटो कैसे भेजते हैं?', 'फोन में अक्षर बड़े कैसे करें?'],
  mr: ['व्हॉट्सअ‍ॅपवर फोटो कसा पाठवायचा?', 'फोनवरील अक्षरे मोठी कशी करावीत?'],
  hinglish: ['WhatsApp par photo kaise bhejte hain?', 'Phone par text bada kaise karein?'],
};

export function CompanionPage({
  user,
  language,
  onChangeLanguage,
}: {
  user: UserProfile;
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
}) {
  const copy = getCopy(language);
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechInputSupported = typeof window !== 'undefined' && Boolean(getSpeechRecognitionCtor());
  const speechOutputSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await api.listConversations();
        if (!active) return;
        setConversations(res.conversations);
        if (res.conversations.length > 0) {
          setActiveConvId(res.conversations[0].id);
        }
      } catch (err) {
        if (!active) return;
        setError({
          code: err instanceof ApiClientError ? err.code : 'LOAD_ERROR',
          message: err instanceof Error ? err.message : 'Unable to load conversations.',
        });
      } finally {
        if (active) setLoadingList(false);
      }
    }
    load();
    return () => {
      active = false;
      recognitionRef.current?.stop();
      if (speechOutputSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speechOutputSupported]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    let active = true;
    api
      .getMessages(activeConvId)
      .then((res) => {
        if (active) setMessages(res.messages);
      })
      .catch(() => {
        if (active) setMessages([]);
      });
    return () => {
      active = false;
    };
  }, [activeConvId]);

  async function sendMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;
    setError(null);
    setLastFailedPrompt(null);
    setSending(true);
    try {
      const res = await api.chat({
        conversationId: activeConvId,
        message: trimmed,
        language,
      });
      setActiveConvId(res.conversationId);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setInput('');
      const refreshed = await api.listConversations();
      setConversations(refreshed.conversations);
    } catch (err) {
      setLastFailedPrompt(trimmed);
      if (err instanceof ApiClientError) {
        setError({ code: err.code, message: err.message });
      } else {
        setError({ code: 'NETWORK_ERROR', message: 'Could not reach Buddy AI right now.' });
      }
    } finally {
      setSending(false);
    }
  }

  function handleVoiceInput() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new Ctor();
    rec.lang = VOICE_LANG_MAP[language];
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  function handleSpeak(msg: AiMessage) {
    if (!speechOutputSupported) return;
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(msg.content);
    utterance.lang = VOICE_LANG_MAP[msg.language || language];
    utterance.rate = 0.92;
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utterance);
  }

  async function handleDeleteConversation(id: string) {
    try {
      await api.deleteConversation(id);
      const next = conversations.filter((c) => c.id !== id);
      setConversations(next);
      if (activeConvId === id) {
        setActiveConvId(next[0]?.id);
      }
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl dark:text-white">
            {copy.tileCompanionTitle}
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-300">
            Hello {user.displayName}. Ask any everyday question in your preferred language.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="companion-lang" className="text-sm font-semibold text-stone-700 dark:text-slate-300">
            {copy.languageLabel}:
          </label>
          <select
            id="companion-lang"
            value={language}
            onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {LANGUAGE_LABELS.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Conversation History Sidebar */}
        <aside className="hc-surface space-y-3 rounded-2xl border border-stone-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => {
              setActiveConvId(undefined);
              setMessages([]);
              setError(null);
            }}
            className="min-h-[44px] inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1F5E4B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#174839] dark:bg-emerald-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Conversation</span>
          </button>

          {loadingList ? (
            <p className="py-4 text-sm text-stone-500 dark:text-slate-400">{copy.loading}</p>
          ) : conversations.length === 0 ? (
            <p className="py-4 text-sm text-stone-600 dark:text-slate-400">
              No past chats yet. Pick a starter question or type below.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {conversations.map((conv) => (
                <li key={conv.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveConvId(conv.id)}
                    className={`min-h-[44px] flex-1 truncate rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${
                      activeConvId === conv.id
                        ? 'bg-stone-100 text-stone-900 font-semibold dark:bg-slate-800 dark:text-white'
                        : 'text-stone-700 hover:bg-stone-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete conversation ${conv.title}`}
                    onClick={() => handleDeleteConversation(conv.id)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950 dark:hover:text-red-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-stone-200 pt-3 text-xs text-stone-600 dark:border-slate-800 dark:text-slate-400">
            Voice status: {speechInputSupported ? 'Microphone ready' : 'Voice dictation unavailable in this browser'} ·{' '}
            {speechOutputSupported ? 'Read-aloud ready' : 'Read-aloud unavailable'}
          </div>
        </aside>

        {/* Main Chat Area */}
        <section className="hc-surface flex min-h-[460px] flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex-1 space-y-4 overflow-y-auto pb-4">
            {messages.length === 0 && (
              <div className="space-y-4 py-6">
                <p className="text-base font-medium text-stone-700 dark:text-slate-300">
                  Try asking Buddy one of these everyday questions:
                </p>
                <div className="flex flex-wrap gap-2">
                  {(QUICK_PROMPTS[language] || QUICK_PROMPTS.en).map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className="min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-4 py-2 text-left text-sm font-medium text-stone-900 hover:border-[#1F5E4B] hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1.5 rounded-2xl p-4 ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-[85%] bg-[#1F5E4B] text-white dark:bg-emerald-800'
                    : 'mr-auto max-w-[90%] border border-stone-200 bg-stone-50 text-stone-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-4 text-xs opacity-80">
                  <span className="font-semibold">{msg.role === 'user' ? 'You' : 'Buddy'}</span>
                  {msg.role === 'assistant' && speechOutputSupported && (
                    <button
                      type="button"
                      onClick={() => handleSpeak(msg)}
                      aria-label={speakingId === msg.id ? 'Stop reading aloud' : 'Read message aloud'}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 py-1 font-medium hover:bg-stone-200 dark:hover:bg-slate-700"
                    >
                      {speakingId === msg.id ? (
                        <>
                          <VolumeX className="h-4 w-4" aria-hidden="true" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-4 w-4" aria-hidden="true" />
                          <span>Listen</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-base leading-relaxed">{msg.content}</p>
              </div>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/70 dark:text-red-100"
            >
              <div>
                <p className="font-semibold">
                  {error.code === 'MISSING_API_KEY'
                    ? 'AI service is not configured yet (MISSING_API_KEY)'
                    : `AI Error (${error.code})`}
                </p>
                <p className="mt-0.5">{error.message}</p>
              </div>
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => sendMessage(lastFailedPrompt)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-red-800 px-3 py-1.5 font-semibold text-white hover:bg-red-900"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>{copy.retry}</span>
                </button>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="flex flex-col gap-3 border-t border-stone-200 pt-4 sm:flex-row dark:border-slate-800"
          >
            <label htmlFor="companion-input" className="sr-only">
              Ask Buddy a question
            </label>
            <input
              id="companion-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type your question here..."
              className="min-h-[48px] flex-1 rounded-xl border border-stone-300 bg-white px-4 text-base text-stone-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="flex gap-2">
              {speechInputSupported && (
                <button
                  type="button"
                  onClick={handleVoiceInput}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                  className={`min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl border px-3 font-semibold ${
                    listening
                      ? 'border-red-600 bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200'
                      : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {listening ? <MicOff className="h-5 w-5" aria-hidden="true" /> : <Mic className="h-5 w-5" aria-hidden="true" />}
                </button>
              )}
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="min-h-[48px] inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1F5E4B] px-5 font-semibold text-white hover:bg-[#174839] disabled:opacity-50 sm:flex-initial dark:bg-emerald-700"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>{sending ? 'Sending...' : 'Send'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
