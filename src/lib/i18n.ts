import type { SupportedLanguage } from '../../shared/types';

export interface UiCopy {
  brand: string;
  navHome: string;
  navCompanion: string;
  navScam: string;
  navCare: string;
  signIn: string;
  createAccount: string;
  signOut: string;
  heroTitle: string;
  heroSubtitle: string;
  dashboardGreeting: string;
  tileCompanionTitle: string;
  tileCompanionDesc: string;
  tileScamTitle: string;
  tileScamDesc: string;
  tileCheckinTitle: string;
  tileCheckinDesc: string;
  tileLessonsTitle: string;
  tileLessonsDesc: string;
  tileRemindersTitle: string;
  tileRemindersDesc: string;
  tileFamilyTitle: string;
  tileFamilyDesc: string;
  tileMessagingTitle: string;
  tileMessagingDesc: string;
  tileSettingsTitle: string;
  tileSettingsDesc: string;
  retry: string;
  loading: string;
  languageLabel: string;
}

const COPY: Record<SupportedLanguage, UiCopy> = {
  en: {
    brand: 'Buddy Elder AI',
    navHome: 'Home',
    navCompanion: 'Companion',
    navScam: 'Scam Shield',
    navCare: 'Care & Tools',
    signIn: 'Sign In',
    createAccount: 'Create Account',
    signOut: 'Sign Out',
    heroTitle: 'A calm everyday companion for safer, independent living',
    heroSubtitle:
      'Ask everyday tech questions in plain language, verify suspicious calls or messages before clicking, check in daily, and share only what you choose with family.',
    dashboardGreeting: 'Welcome back',
    tileCompanionTitle: 'Ask Buddy',
    tileCompanionDesc: 'Patient answers for phones, WhatsApp, banking habits, and daily questions.',
    tileScamTitle: 'Is This Safe?',
    tileScamDesc: 'Paste any message, link, or call summary to check for scam patterns.',
    tileCheckinTitle: 'Daily Check-In',
    tileCheckinDesc: 'Log mood, energy, water, and medicines once a day.',
    tileLessonsTitle: 'Safety Lessons',
    tileLessonsDesc: 'Short step-by-step guides on OTP, QR codes, and digital safety.',
    tileRemindersTitle: 'Reminders',
    tileRemindersDesc: 'Manage medicine, appointment, and hydration reminders.',
    tileFamilyTitle: 'Family Permissions',
    tileFamilyDesc: 'Create invite codes and control exactly what caregivers see.',
    tileMessagingTitle: 'WhatsApp & SMS',
    tileMessagingDesc: 'Verify your own phone number with a personal HELLO message.',
    tileSettingsTitle: 'Accessibility & Account',
    tileSettingsDesc: 'Adjust text size, high contrast, dark mode, emergency contacts, or export data.',
    retry: 'Try Again',
    loading: 'Loading...',
    languageLabel: 'Language',
  },
  hi: {
    brand: 'बडी एल्डर AI',
    navHome: 'होम',
    navCompanion: 'साथी चैट',
    navScam: 'स्कैम जांच',
    navCare: 'देखभाल और टूल',
    signIn: 'लॉग इन करें',
    createAccount: 'नया खाता बनाएं',
    signOut: 'लॉग आउट',
    heroTitle: 'सुरक्षित और आत्मनिर्भर जीवन के लिए एक शांत दैनिक साथी',
    heroSubtitle:
      'सरल भाषा में रोज़मर्रा के सवाल पूछें, संदिग्ध कॉल या संदेशों की जांच करें, दैनिक स्वास्थ्य अपडेट लिखें और परिवार के साथ अपनी पसंद के अनुसार जानकारी साझा करें।',
    dashboardGreeting: 'वापसी पर स्वागत है',
    tileCompanionTitle: 'बडी से पूछें',
    tileCompanionDesc: 'फोन, व्हाट्सएप और रोज़मर्रा के सवालों के आसान जवाब पाएं।',
    tileScamTitle: 'क्या यह सुरक्षित है?',
    tileScamDesc: 'धोखाधड़ी की जांच के लिए कोई भी संदेश या लिंक यहां पेस्ट करें।',
    tileCheckinTitle: 'दैनिक चेक-इन',
    tileCheckinDesc: 'दिन में एक बार मूड, ऊर्जा, पानी और दवाइयों की जानकारी दर्ज करें।',
    tileLessonsTitle: 'सुरक्षा पाठ',
    tileLessonsDesc: 'OTP, QR कोड और डिजिटल सुरक्षा पर आसान कदम-दर-कदम गाइड।',
    tileRemindersTitle: 'रिमाइंडर',
    tileRemindersDesc: 'दवाई, डॉक्टर और पानी के समय के रिमाइंडर संभालें।',
    tileFamilyTitle: 'परिवार की अनुमतियां',
    tileFamilyDesc: 'इनवाइट कोड बनाएं और तय करें कि परिवार क्या देख सकता है।',
    tileMessagingTitle: 'व्हाट्सएप और SMS',
    tileMessagingDesc: 'अपने फोन से HELLO संदेश भेजकर अपना नंबर सत्यापित करें।',
    tileSettingsTitle: 'पहुंच और खाता',
    tileSettingsDesc: 'टेक्स्ट का आकार, हाई कंट्रास्ट, डार्क मोड और आपातकालीन संपर्क बदलें।',
    retry: 'फिर से कोशिश करें',
    loading: 'लोड हो रहा है...',
    languageLabel: 'भाषा',
  },
  mr: {
    brand: 'बडी एल्डर AI',
    navHome: 'मुख्यपृष्ठ',
    navCompanion: 'साथी चॅट',
    navScam: 'फसवणूक तपासणी',
    navCare: 'काळजी व साधने',
    signIn: 'साइन इन',
    createAccount: 'नवीन खाते तयार करा',
    signOut: 'साइन आउट',
    heroTitle: 'सुरक्षित आणि स्वावलंबी दैनंदिन जीवनासाठी एक शांत सोबती',
    heroSubtitle:
      'सोप्या भाषेत दैनंदिन प्रश्न विचारा, संशयास्पद कॉल किंवा संदेश तपासा, दररोजची नोंद ठेवा आणि कुटुंबाशी फक्त निवडलेली माहिती शेअर करा.',
    dashboardGreeting: 'पुन्हा स्वागत आहे',
    tileCompanionTitle: 'बडीला विचारा',
    tileCompanionDesc: 'फोन, व्हॉट्सअ‍ॅप आणि दैनंदिन प्रश्नांसाठी शांत मार्गदर्शन.',
    tileScamTitle: 'हे सुरक्षित आहे का?',
    tileScamDesc: 'फसवणूक तपासण्यासाठी कोणताही संदेश किंवा लिंक येथे पेस्ट करा.',
    tileCheckinTitle: 'दैनंदिन चेक-इन',
    tileCheckinDesc: 'दिवसातून एकदा मूड, ऊर्जा, पाणी आणि औषधांची नोंद करा.',
    tileLessonsTitle: 'सुरक्षा धडे',
    tileLessonsDesc: 'OTP, QR कोड आणि डिजिटल सुरक्षेचे सोपे टप्पे.',
    tileRemindersTitle: 'स्मरणपत्रे',
    tileRemindersDesc: 'औषधे, तपासणी आणि पाण्याची आठवण ठेवा.',
    tileFamilyTitle: 'कुटुंब परवानग्या',
    tileFamilyDesc: 'निमंत्रण कोड तयार करा आणि कुटुंबाला काय दिसेल ते ठरवा.',
    tileMessagingTitle: 'व्हॉट्सअ‍ॅप व SMS',
    tileMessagingDesc: 'तुमच्या स्वतःच्या फोनवरून HELLO संदेशाद्वारे नंबर पडताळा.',
    tileSettingsTitle: 'सुलभता आणि खाते',
    tileSettingsDesc: 'अक्षरांचा आकार, हाय कॉन्ट्रास्ट, डार्क मोड आणि आपत्कालीन संपर्क बदला.',
    retry: 'पुन्हा प्रयत्न करा',
    loading: 'लोड होत आहे...',
    languageLabel: 'भाषा',
  },
  hinglish: {
    brand: 'Buddy Elder AI',
    navHome: 'Home',
    navCompanion: 'Companion',
    navScam: 'Scam Shield',
    navCare: 'Care & Tools',
    signIn: 'Sign In',
    createAccount: 'Naya Account Banayein',
    signOut: 'Sign Out',
    heroTitle: 'Safe aur independent rozmarra zindagi ke liye ek shaant saathi',
    heroSubtitle:
      'Aasaan bhasha mein phone aur tech ke sawaal poochein, suspicious calls ya messages check karein, daily check-in karein aur family ke saath sirf apni marzi ki info share karein.',
    dashboardGreeting: 'Wapas swagat hai',
    tileCompanionTitle: 'Buddy Se Poochein',
    tileCompanionDesc: 'Phone, WhatsApp aur daily sawaalon ke seedhe, patient jawaab.',
    tileScamTitle: 'Kya Yeh Safe Hai?',
    tileScamDesc: 'Koi bhi message, link ya call details paste karke scam check karein.',
    tileCheckinTitle: 'Daily Check-In',
    tileCheckinDesc: 'Roz ek baar mood, energy, paani aur dawai log karein.',
    tileLessonsTitle: 'Safety Lessons',
    tileLessonsDesc: 'OTP, QR codes aur online safety par short step-by-step guides.',
    tileRemindersTitle: 'Reminders',
    tileRemindersDesc: 'Dawai, doctor visit aur paani ke reminders manage karein.',
    tileFamilyTitle: 'Family Permissions',
    tileFamilyDesc: 'Invite code banayein aur control karein ki caregiver kya dekh sake.',
    tileMessagingTitle: 'WhatsApp & SMS',
    tileMessagingDesc: 'Apne khud ke phone se HELLO bhejkar apna number verify karein.',
    tileSettingsTitle: 'Accessibility & Account',
    tileSettingsDesc: 'Text size, high contrast, dark mode, emergency contacts aur data export.',
    retry: 'Dobara Try Karein',
    loading: 'Load ho raha hai...',
    languageLabel: 'Bhasha',
  },
};

export function getCopy(lang: SupportedLanguage): UiCopy {
  return COPY[lang] || COPY.en;
}

export const LANGUAGE_LABELS: Array<{ code: SupportedLanguage; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'mr', label: 'मराठी' },
  { code: 'hinglish', label: 'Hinglish' },
];
