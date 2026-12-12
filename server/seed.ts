import type { DbAdapter } from './db.ts';

interface SeedLesson {
  id: string;
  slug: string;
  category: string;
  durationMin: number;
  sortOrder: number;
  title: { en: string; hi: string; mr: string; hinglish: string };
  summary: { en: string; hi: string; mr: string; hinglish: string };
  steps: { en: string[]; hi: string[]; mr: string[]; hinglish: string[] };
}

export const INITIAL_LESSONS: SeedLesson[] = [
  {
    id: 'lesson_otp_safety',
    slug: 'never-share-otp-or-pin',
    category: 'Banking Safety',
    durationMin: 4,
    sortOrder: 1,
    title: {
      en: 'Why Banks Never Ask for Your OTP or UPI PIN',
      hi: 'बैंक कभी आपका OTP या UPI पिन क्यों नहीं मांगते',
      mr: 'बँक कधीही तुमचा OTP किंवा UPI पिन का विचारत नाही',
      hinglish: 'Banks Kabhi Aapka OTP Ya UPI PIN Kyon Nahi Maangte',
    },
    summary: {
      en: 'Learn the 3-second pause habit before sharing any code or clicking KYC urgency links.',
      hi: 'कोई भी कोड साझा करने या KYC लिंक पर क्लिक करने से पहले 3 सेकंड रुकने की आदत सीखें।',
      mr: 'कोणताही कोड शेअर करण्यापूर्वी किंवा KYC लिंकवर क्लिक करण्यापूर्वी 3 सेकंद थांबण्याची सवय शिका.',
      hinglish: 'Koi bhi code share karne ya KYC link par click karne se pehle 3 second rukne ki aadat seekhein.',
    },
    steps: {
      en: [
        'An OTP is a private key for taking money OUT of your account, never for receiving money.',
        'Legitimate bank staff will never threaten to freeze your account in 2 hours over a phone call.',
        'Hang up and call the toll-free number printed on the back of your debit card or passbook.',
      ],
      hi: [
        'OTP आपके खाते से पैसे निकालने की चाबी है, पैसे पाने के लिए कभी OTP नहीं लगता।',
        'असली बैंक अधिकारी कभी फोन पर 2 घंटे में खाता बंद करने की धमकी नहीं देते।',
        'कॉल काटें और अपने डेबिट कार्ड या पासबुक के पीछे लिखे नंबर पर खुद कॉल करें।',
      ],
      mr: [
        'OTP ही तुमच्या खात्यातून पैसे काढण्याची किल्ली आहे; पैसे येण्यासाठी OTP लागत नाही.',
        'खरे बँक कर्मचारी कधीही फोनवर 2 तासांत खाते बंद करण्याची धमकी देत नाहीत.',
        'कॉल कट करा आणि तुमच्या डेबिट कार्ड किंवा पासबुकच्या मागे दिलेल्या नंबरवर कॉल करा.',
      ],
      hinglish: [
        'OTP aapke account se paise nikaalne ki key hai, paise receive karne ke liye kabhi OTP nahi lagta.',
        'Asli bank staff kabhi phone par 2 ghante mein account block karne ki dhamki nahi dete.',
        'Call disconnect karein aur debit card ya passbook ke peeche likhe official number par khud call karein.',
      ],
    },
  },
  {
    id: 'lesson_screen_share',
    slug: 'spot-remote-access-apps',
    category: 'Device Safety',
    durationMin: 5,
    sortOrder: 2,
    title: {
      en: 'Avoiding Fake Customer Care & Screen-Sharing Apps',
      hi: 'नकली कस्टमर केयर और स्क्रीन-शेयरिंग ऐप्स से बचाव',
      mr: 'बनावट कस्टमर केअर आणि स्क्रीन-शेअरिंग अ‍ॅप्सपासून सावधगिरी',
      hinglish: 'Fake Customer Care Aur Screen-Sharing Apps Se Kaise Bachein',
    },
    summary: {
      en: 'Recognize when a caller asks you to install AnyDesk, TeamViewer, or QuickSupport.',
      hi: 'पहचानें जब कोई कॉलर आपसे AnyDesk, TeamViewer या QuickSupport इंस्टॉल करने को कहे।',
      mr: 'कॉल करणारी व्यक्ती AnyDesk, TeamViewer किंवा QuickSupport इन्स्टॉल करायला सांगत असल्यास ओळखा.',
      hinglish: 'Pehchaanein jab koi caller aapse AnyDesk, TeamViewer ya QuickSupport install karne ko kahe.',
    },
    steps: {
      en: [
        'Never search Google for customer care numbers—always open the official app or bill statement.',
        'Screen-sharing apps let strangers watch your SMS OTPs and banking PINs in real time.',
        'If anyone asks you to install a support app for a refund, end the call immediately.',
      ],
      hi: [
        'कस्टमर केयर नंबर कभी Google पर न खोजें—हमेशा आधिकारिक ऐप या बिल देखें।',
        'स्क्रीन-शेयरिंग ऐप से अनजान लोग आपके SMS OTP और पिन लाइव देख सकते हैं।',
        'यदि कोई रिफंड के लिए सपोर्ट ऐप डाउनलोड करने को कहे, तो तुरंत कॉल काट दें।',
      ],
      mr: [
        'कस्टमर केअर नंबर Google वर शोधू नका—नेहमी अधिकृत अ‍ॅप किंवा बिल तपासा.',
        'स्क्रीन-शेअरिंग अ‍ॅपमुळे अनोळखी व्यक्ती तुमचे SMS OTP आणि पिन पाहू शकतात.',
        'रिफंडसाठी कोणी सपोर्ट अ‍ॅप डाउनलोड करायला सांगितल्यास लगेच कॉल बंद करा.',
      ],
      hinglish: [
        'Customer care number kabhi Google par search na karein—hamesha official app ya bill dekhein.',
        'Screen-sharing apps se strangers aapke SMS OTP aur PIN live dekh sakte hain.',
        'Agar koi refund ke liye support app install karne ko bole, toh turant call cut karein.',
      ],
    },
  },
  {
    id: 'lesson_family_impersonation',
    slug: 'verify-urgent-family-requests',
    category: 'Family Safety',
    durationMin: 4,
    sortOrder: 3,
    title: {
      en: 'Verifying Urgent Family or Digital Arrest Calls',
      hi: 'अचानक आने वाले पारिवारिक या "डिजिटल अरेस्ट" कॉल की जांच',
      mr: 'तातडीच्या कौटुंबिक किंवा "डिजिटल अरेस्ट" कॉलची पडताळणी',
      hinglish: 'Urgent Family Ya "Digital Arrest" Calls Ko Verify Kaise Karein',
    },
    summary: {
      en: 'What to do if a stranger claims to be police, customs, or a relative in sudden trouble.',
      hi: 'अगर कोई अनजान व्यक्ति पुलिस, कस्टम या मुसीबत में फंसे रिश्तेदार का दावा करे तो क्या करें।',
      mr: 'जर कोणी पोलीस, कस्टम किंवा अडचणीत सापडलेला नातेवाईक असल्याचे सांगितले तर काय करावे.',
      hinglish: 'Agar koi unknown caller police, customs ya trouble mein relative hone ka daava kare toh kya karein.',
    },
    steps: {
      en: [
        'Real police or courts never conduct "digital arrests" or demand money over WhatsApp video calls.',
        'If a message claims a grandchild or relative needs urgent cash, call their saved number directly.',
        'Use Buddy Scam Shield or call your trusted caregiver before sending any money.',
      ],
      hi: [
        'असली पुलिस या अदालत कभी व्हाट्सएप वीडियो कॉल पर "डिजिटल अरेस्ट" या पैसे की मांग नहीं करती।',
        'यदि कोई संदेश रिश्तेदार की मदद के लिए पैसे मांगे, तो उनके सेव किए हुए नंबर पर खुद कॉल करें।',
        'पैसे भेजने से पहले Buddy Scam Shield का उपयोग करें या अपने परिवार के सदस्य से बात करें।',
      ],
      mr: [
        'खरे पोलीस किंवा न्यायालय कधीही व्हॉट्सअ‍ॅप व्हिडिओ कॉलवर "डिजिटल अरेस्ट" किंवा पैशांची मागणी करत नाही.',
        'जर मेसेजमध्ये नातेवाईकासाठी तातडीचे पैसे मागितले असतील, तर त्यांच्या सेव्ह केलेल्या नंबरवर कॉल करा.',
        'पैसे पाठवण्यापूर्वी Buddy Scam Shield वापरा किंवा कुटुंबातील सदस्याशी बोला.',
      ],
      hinglish: [
        'Asli police ya court kabhi WhatsApp video call par "digital arrest" ya paise nahi maangti.',
        'Agar koi message bole ki relative ko urgent paise chahiye, toh unke saved number par khud call karein.',
        'Paise bhejne se pehle Buddy Scam Shield check karein ya apne caregiver ko call karein.',
      ],
    },
  },
  {
    id: 'lesson_whatsapp_privacy',
    slug: 'safe-whatsapp-and-qr-codes',
    category: 'Messaging & UPI',
    durationMin: 3,
    sortOrder: 4,
    title: {
      en: 'Safe QR Codes & Unknown WhatsApp Links',
      hi: 'सुरक्षित QR कोड और अनजान व्हाट्सएप लिंक',
      mr: 'सुरक्षित QR कोड आणि अनोळखी व्हॉट्सअ‍ॅप लिंक्स',
      hinglish: 'Safe QR Codes Aur Unknown WhatsApp Links',
    },
    summary: {
      en: 'Understand why scanning a QR code is only for paying—never for receiving money.',
      hi: 'जानें कि QR कोड स्कैन करना केवल पैसे भेजने के लिए होता है, पैसे पाने के लिए कभी नहीं।',
      mr: 'QR कोड स्कॅन करणे फक्त पैसे देण्यासाठी असते, पैसे मिळवण्यासाठी कधीही नसते हे समजून घ्या.',
      hinglish: 'Samjhein ki QR code scan karna sirf paise dene ke liye hota hai, paise lene ke liye kabhi nahi.',
    },
    steps: {
      en: [
        'To receive money on UPI, you never need to scan a QR code or enter your UPI PIN.',
        'Ignore lottery, free electricity subsidy, or courier-held messages with shortened links.',
        'Keep WhatsApp two-step verification turned on in Account Settings.',
      ],
      hi: [
        'UPI पर पैसे पाने के लिए आपको कभी QR कोड स्कैन करने या UPI पिन डालने की जरूरत नहीं होती।',
        'लॉटरी, मुफ्त बिजली या पार्सल रुकने वाले छोटे लिंक वाले संदेशों पर क्लिक न करें।',
        'व्हाट्सएप की अकाउंट सेटिंग्स में टू-स्टेप वेरिफिकेशन चालू रखें।',
      ],
      mr: [
        'UPI वर पैसे मिळवण्यासाठी तुम्हाला कधीही QR कोड स्कॅन करण्याची किंवा पिन टाकण्याची गरज नसते.',
        'लॉटरी, मोफत वीज किंवा पार्सल अडकल्याच्या शॉर्ट लिंक मेसेजकडे दुर्लक्ष करा.',
        'व्हॉट्सअ‍ॅपच्या अकाउंट सेटिंग्जमध्ये टू-स्टेप व्हेरिफिकेशन सुरू ठेवा.',
      ],
      hinglish: [
        'UPI par paise receive karne ke liye kabhi QR code scan ya UPI PIN enter karne ki zaroorat nahi hoti.',
        'Lottery, free subsidy ya courier ruka hone wale short links par bilkul click na karein.',
        'WhatsApp Account Settings mein Two-Step Verification hamesha on rakhein.',
      ],
    },
  },
];

export async function seedDatabase(adapter: DbAdapter): Promise<void> {
  for (const lesson of INITIAL_LESSONS) {
    await adapter.execute(
      `INSERT INTO lessons (id, slug, category, title_json, summary_json, steps_json, duration_min, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (slug) DO NOTHING`,
      [
        lesson.id,
        lesson.slug,
        lesson.category,
        JSON.stringify(lesson.title),
        JSON.stringify(lesson.summary),
        JSON.stringify(lesson.steps),
        lesson.durationMin,
        lesson.sortOrder,
      ]
    );
  }
}
