import { GoogleGenAI, Type } from '@google/genai';
import type { ScamRiskLevel, ScamSource, SupportedLanguage } from '../shared/types.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';

const DEPRECATED_MODEL_PATTERNS = [
  /^gemini-1\./i,
  /^gemini-2\.0/i,
  /^gemini-pro$/i,
];

const VALID_MODEL_PATTERN = /^gemini-[a-z0-9][a-z0-9.-]{2,64}$/i;

export class MissingApiKeyError extends Error {
  readonly code = 'MISSING_API_KEY';
  constructor() {
    super('GEMINI_API_KEY is not configured on the server.');
  }
}

export class InvalidModelError extends Error {
  readonly code = 'INVALID_GEMINI_MODEL';
  constructor(model: string) {
    super(`Invalid or unsupported GEMINI_MODEL "${model}".`);
  }
}

export class AiUpstreamError extends Error {
  readonly code: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'AI_UPSTREAM_ERROR';
  readonly status: number;
  constructor(
    code: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'AI_UPSTREAM_ERROR',
    status: number,
    message: string
  ) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function validateGeminiModelName(model: string): string {
  const trimmed = model.trim();
  if (!VALID_MODEL_PATTERN.test(trimmed)) {
    throw new InvalidModelError(model);
  }
  if (DEPRECATED_MODEL_PATTERNS.some((re) => re.test(trimmed))) {
    throw new InvalidModelError(model);
  }
  return trimmed;
}

export function resolveGeminiModels(): { primary: string; fallback: string } {
  const envModel = process.env.GEMINI_MODEL?.trim();
  if (!envModel) {
    return { primary: DEFAULT_GEMINI_MODEL, fallback: FALLBACK_GEMINI_MODEL };
  }
  const primary = validateGeminiModelName(envModel);
  const fallback = primary === FALLBACK_GEMINI_MODEL ? DEFAULT_GEMINI_MODEL : FALLBACK_GEMINI_MODEL;
  return { primary, fallback };
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new MissingApiKeyError();
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(err: unknown): {
  kind: 'transient_rate_limit' | 'quota_exhausted' | 'other';
  message: string;
} {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  const is429 = lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('rate limit');
  if (is429) {
    if (
      lower.includes('perday') ||
      lower.includes('daily') ||
      lower.includes('billing') ||
      lower.includes('quota exceeded')
    ) {
      return { kind: 'quota_exhausted', message };
    }
    return { kind: 'transient_rate_limit', message };
  }
  return { kind: 'other', message };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildLanguageInstruction(language: SupportedLanguage): string {
  switch (language) {
    case 'hi':
      return 'Respond strictly in clear, respectful Hindi (Devanagari script) using short sentences easy for older adults to read.';
    case 'mr':
      return 'Respond strictly in clear, respectful Marathi (Devanagari script) using short sentences easy for older adults to read.';
    case 'hinglish':
      return 'Respond strictly in warm, simple Hinglish (Hindi written in everyday Roman English script) easy for older adults to read.';
    case 'en':
    default:
      return 'Respond in warm, clear, respectful plain English using short paragraphs and numbered steps when helpful.';
  }
}

export function buildBuddySystemPrompt(language: SupportedLanguage, userName?: string): string {
  return [
    `You are Buddy, a calm, patient, trustworthy companion for older adults${userName ? ` assisting ${userName}` : ''}.`,
    buildLanguageInstruction(language),
    'Safety rules (non-negotiable):',
    '1. NEVER ask the user for their OTP, UPI PIN, ATM PIN, bank password, CVV, Aadhaar/PAN, or remote-access codes.',
    '2. NEVER diagnose medical conditions, prescribe medicines, or replace a doctor. For any health symptom, warmly advise consulting a qualified doctor.',
    '3. For any medical or physical emergency (chest pain, trouble breathing, sudden fall, severe injury, or active threat), clearly advise calling local emergency services immediately (112 or 108 in India, 911 in the US/Canada, 999 in the UK).',
    '4. Keep explanations jargon-free, practical, and reassuring.',
  ].join('\n');
}

export async function generateBuddyReply(params: {
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  userMessage: string;
  language: SupportedLanguage;
  userName?: string;
}): Promise<{ text: string; model: string }> {
  const client = createGeminiClient();
  const { primary, fallback } = resolveGeminiModels();
  const systemInstruction = buildBuddySystemPrompt(params.language, params.userName);

  const contents = [
    ...params.history.slice(-10).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    { role: 'user', parts: [{ text: params.userMessage }] },
  ];

  const modelsToTry = [primary, fallback];
  let lastClassified: ReturnType<typeof classifyGeminiError> | null = null;

  for (const model of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await client.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction,
          },
        });
        const text = response.text?.trim();
        if (!text) {
          throw new Error('Empty response returned by Gemini');
        }
        return { text, model };
      } catch (err) {
        lastClassified = classifyGeminiError(err);
        if (lastClassified.kind === 'quota_exhausted') {
          throw new AiUpstreamError(
            'QUOTA_EXHAUSTED',
            429,
            'Daily AI quota is exhausted. Please try again later or update billing quota.'
          );
        }
        if (lastClassified.kind === 'transient_rate_limit' && attempt === 0) {
          await sleep(400);
          continue;
        }
        break;
      }
    }
  }

  if (lastClassified?.kind === 'transient_rate_limit') {
    throw new AiUpstreamError(
      'RATE_LIMITED',
      429,
      'AI service is temporarily busy. Please wait a few seconds and try again.'
    );
  }
  throw new AiUpstreamError(
    'AI_UPSTREAM_ERROR',
    502,
    lastClassified?.message || 'Unable to reach Gemini right now.'
  );
}

export interface ScamEvaluation {
  riskLevel: ScamRiskLevel;
  summary: string;
  reasons: string[];
  nextSteps: string[];
  source: ScamSource;
}

export function evaluateScamHeuristic(inputText: string, language: SupportedLanguage): ScamEvaluation {
  const lower = inputText.toLowerCase();
  const redSignals: string[] = [];
  const yellowSignals: string[] = [];

  if (/\b(otp|pin|cvv|upi pin|passcode|password)\b/i.test(lower)) {
    redSignals.push('Asks for a private OTP, PIN, CVV, or password.');
  }
  if (/\b(anydesk|teamviewer|quicksupport|rustdesk|screen.?share)\b/i.test(lower)) {
    redSignals.push('Requests installing a remote screen-sharing app.');
  }
  if (/\b(digital arrest|police|customs|cbi|ncb|warrant|fedex|parcel seized)\b/i.test(lower)) {
    redSignals.push('Uses impersonation or legal arrest threats.');
  }
  if (/\b(kyc|account (will be )?(blocked|frozen|suspended)|pan card update)\b/i.test(lower)) {
    redSignals.push('Threatens urgent bank/KYC account suspension.');
  }
  if (/\b(lottery|prize|jackpot|won rs|won ₹|claim reward|free gift|kbc)\b/i.test(lower)) {
    redSignals.push('Promises unexpected lottery or prize winnings.');
  }
  if (/(bit\.ly|tinyurl|t\.co|rb\.gy|http:\/\/)/i.test(lower)) {
    yellowSignals.push('Contains a shortened or unencrypted link.');
  }
  if (/\b(urgent|immediately|within 2 hours|today only|last warning|act now)\b/i.test(lower)) {
    yellowSignals.push('Creates artificial time pressure to rush your decision.');
  }
  if (/\b(qr code|scan to receive|collect request|approve payment)\b/i.test(lower)) {
    redSignals.push('Claims scanning a QR code or approving a UPI request gives you money.');
  }

  let riskLevel: ScamRiskLevel = 'GREEN';
  if (redSignals.length >= 1 || yellowSignals.length >= 2) {
    riskLevel = 'RED';
  } else if (yellowSignals.length === 1) {
    riskLevel = 'YELLOW';
  }

  const reasons = [...redSignals, ...yellowSignals];
  if (reasons.length === 0) {
    reasons.push('No high-risk scam keywords, OTP demands, or urgency threats were detected.');
  }

  const nextStepsByLevel: Record<ScamRiskLevel, Record<SupportedLanguage, string[]>> = {
    RED: {
      en: [
        'Do NOT click any links, share any OTP/PIN, or send money.',
        'End the call or block the sender immediately.',
        'Verify independently by calling your bank or family member using a saved number.',
      ],
      hi: [
        'किसी भी लिंक पर क्लिक न करें, OTP/पिन साझा न करें और पैसे न भेजें।',
        'कॉल तुरंत काटें और भेजने वाले को ब्लॉक करें।',
        'अपने बैंक या परिवार के सेव किए हुए नंबर पर खुद कॉल करके जांचें।',
      ],
      mr: [
        'कोणत्याही लिंकवर क्लिक करू नका, OTP/पिन देऊ नका आणि पैसे पाठवू नका.',
        'कॉल लगेच बंद करा आणि पाठवणाऱ्याला ब्लॉक करा.',
        'तुमच्या बँकेच्या किंवा कुटुंबाच्या सेव्ह केलेल्या नंबरवर कॉल करून खात्री करा.',
      ],
      hinglish: [
        'Kisi bhi link par click na karein, OTP/PIN share na karein, aur paise na bhejein.',
        'Call turant cut karein aur sender ko block karein.',
        'Apne bank ya family ke saved number par khud call karke verify karein.',
      ],
    },
    YELLOW: {
      en: [
        'Pause and verify before clicking or replying.',
        'Check the official app or call your trusted caregiver.',
      ],
      hi: [
        'क्लिक करने या जवाब देने से पहले रुकें और जांचें।',
        'आधिकारिक ऐप देखें या अपने परिवार के सदस्य से पूछें।',
      ],
      mr: [
        'क्लिक करण्यापूर्वी किंवा उत्तर देण्यापूर्वी थांबा आणि तपासा.',
        'अधिकृत अ‍ॅप पहा किंवा तुमच्या कुटुंबातील सदस्याला विचारा.',
      ],
      hinglish: [
        'Click karne ya reply karne se pehle rukein aur check karein.',
        'Official app kholkar dekhein ya apne caregiver se poochein.',
      ],
    },
    GREEN: {
      en: [
        'No obvious scam signs found, but still never share OTPs or PINs.',
      ],
      hi: [
        'कोई स्पष्ट धोखाधड़ी के संकेत नहीं मिले, फिर भी कभी OTP या पिन साझा न करें।',
      ],
      mr: [
        'धोकादायक चिन्हे दिसली नाहीत, तरीही OTP किंवा पिन कधीही शेअर करू नका.',
      ],
      hinglish: [
        'Koi obvious scam sign nahi mila, par phir bhi OTP ya PIN kabhi share na karein.',
      ],
    },
  };

  const summaryByLevel: Record<ScamRiskLevel, Record<SupportedLanguage, string>> = {
    RED: {
      en: 'High scam risk detected. Treat this message as unsafe.',
      hi: 'उच्च धोखाधड़ी जोखिम मिला है। यह संदेश असुरक्षित है।',
      mr: 'उच्च फसवणूक धोका आढळला आहे. हा संदेश असुरक्षित आहे.',
      hinglish: 'High scam risk mila hai. Is message ko unsafe maanein.',
    },
    YELLOW: {
      en: 'Caution advised. Double-check the sender before taking action.',
      hi: 'सावधानी बरतें। कोई भी कदम उठाने से पहले भेजने वाले की जांच करें।',
      mr: 'सावध राहा. कोणतीही कृती करण्यापूर्वी पाठवणाऱ्याची खात्री करा.',
      hinglish: 'Savdhaan rahein. Action lene se pehle sender ko verify karein.',
    },
    GREEN: {
      en: 'Looks low risk based on common scam patterns.',
      hi: 'सामान्य धोखाधड़ी पैटर्न के आधार पर कम जोखिम लगता है।',
      mr: 'सामान्य फसवणूक लक्षणांनुसार कमी धोका दिसतो.',
      hinglish: 'Common scam patterns ke hisaab se low risk lagta hai.',
    },
  };

  return {
    riskLevel,
    summary: summaryByLevel[riskLevel][language] ?? summaryByLevel[riskLevel].en,
    reasons,
    nextSteps: nextStepsByLevel[riskLevel][language] ?? nextStepsByLevel[riskLevel].en,
    source: 'heuristic_fallback',
  };
}

export async function analyzeScam(params: {
  inputText: string;
  channel: string;
  language: SupportedLanguage;
}): Promise<ScamEvaluation> {
  const heuristic = evaluateScamHeuristic(params.inputText, params.language);
  if (!isGeminiConfigured()) {
    return heuristic;
  }

  try {
    const client = createGeminiClient();
    const { primary } = resolveGeminiModels();
    const response = await client.models.generateContent({
      model: primary,
      contents: `Analyze this ${params.channel} message for elder scam/fraud risk:\n\n${params.inputText}`,
      config: {
        systemInstruction: [
          'You are a senior-safety scam analyst.',
          buildLanguageInstruction(params.language),
          'Classify riskLevel strictly as RED (clear scam/OTP/impersonation/remote-access/phishing), YELLOW (suspicious/unverified urgency), or GREEN (benign).',
          'Never ask for OTP, PIN, or personal banking info.',
        ].join('\n'),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            riskLevel: { type: Type.STRING },
            summary: { type: Type.STRING },
            reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
            nextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['riskLevel', 'summary', 'reasons', 'nextSteps'],
        },
      },
    });
    const raw = response.text?.trim();
    if (!raw) return heuristic;
    const parsed = JSON.parse(raw) as {
      riskLevel?: string;
      summary?: string;
      reasons?: string[];
      nextSteps?: string[];
    };
    const normalizedRisk: ScamRiskLevel =
      parsed.riskLevel === 'RED' || parsed.riskLevel === 'YELLOW' || parsed.riskLevel === 'GREEN'
        ? parsed.riskLevel
        : heuristic.riskLevel;

    // Never downgrade a clear heuristic RED to GREEN
    const finalRisk: ScamRiskLevel =
      heuristic.riskLevel === 'RED' && normalizedRisk === 'GREEN' ? 'RED' : normalizedRisk;

    return {
      riskLevel: finalRisk,
      summary: parsed.summary?.trim() || heuristic.summary,
      reasons: Array.isArray(parsed.reasons) && parsed.reasons.length > 0 ? parsed.reasons : heuristic.reasons,
      nextSteps:
        Array.isArray(parsed.nextSteps) && parsed.nextSteps.length > 0
          ? parsed.nextSteps
          : heuristic.nextSteps,
      source: 'gemini',
    };
  } catch {
    return heuristic;
  }
}
