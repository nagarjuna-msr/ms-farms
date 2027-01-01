import type { TabId } from '../types';
import type { VoiceGuide } from '../voice-guide';

export interface MSFarmsGuideAction {
  tab: TabId;
  subTab?: string;
  openModal?: 'none' | 'sheet-link' | 'sheet-paste' | 'sheet-photo' | 'yield' | 'ai' | 'settings';
}

export const GUIDE_CATEGORIES = [
  { id: 'setup', label: 'Setup' },
  { id: 'daily', label: 'Daily' },
  { id: 'billing', label: 'Billing' },
  { id: 'herd', label: 'Herd' },
  { id: 'ai', label: 'Voice AI' }
];

export const GUIDED_DEMOS: Array<VoiceGuide<MSFarmsGuideAction>> = [
  {
    id: 'import-google-sheet',
    number: 1,
    category: 'setup',
    title: 'Google Sheet నుంచి కస్టమర్ల ఇంపోర్ట్',
    subtitle: 'టైప్ చేయకుండానే 30 సెకన్లలో అందరి పేర్లు తెచ్చుకోండి',
    englishLabel: 'Import Customers from Google Sheet',
    duration: '25s',
    lang: 'te-IN',
    steps: [
      {
        id: 'sheet-1',
        caption: 'పైనున్న Sheet బటన్ మీద ట్యాప్ చేయండి',
        voiceText:
          'నమస్కారం అండి! మీ కస్టమర్లందరినీ ఒక్క నిమిషంలో యాప్ లోకి తెచ్చుకోవచ్చు. ముందుగా పైన రైట్ సైడ్ లో ఉన్న Sheet బటన్ మీద ట్యాప్ చేయండి.',
        audioSrc: 'guides-audio/import-google-sheet_0.mp3',
        targetSelector: '[data-tour="header-sheet"]',
        action: { tab: 'today', openModal: 'none' }
      },
      {
        id: 'sheet-2',
        caption: 'Google Sheet లో Share చేసి, లింక్ ఇక్కడ Load చేయండి',
        voiceText:
          'మీ Google Sheet లో Share నొక్కి, Anyone with the link అని సెట్ చేయండి. ఆ లింక్ కాపీ చేసి ఇక్కడ పేస్ట్ చేసి, Load నొక్కితే మీ లిస్ట్ అంతా కింద కనిపిస్తుంది.',
        audioSrc: 'guides-audio/import-google-sheet_1.mp3',
        action: { tab: 'deliveries', openModal: 'sheet-link' }
      },
      {
        id: 'sheet-3',
        caption: 'Replace List ఎంచుకుని గ్రీన్ Import బటన్ నొక్కండి',
        voiceText:
          'శాంపిల్ లిస్ట్ తీసేసి మీ అసలు కస్టమర్లను పెట్టాలంటే Replace List ఎంచుకోండి. ఆ తర్వాత గ్రీన్ Import బటన్ నొక్కితే చాలు, అందరూ నేరుగా Deliveries లోకి వచ్చేస్తారు!',
        audioSrc: 'guides-audio/import-google-sheet_2.mp3',
        action: { tab: 'deliveries', openModal: 'sheet-link' }
      }
    ]
  },
  {
    id: 'scan-notebook-photo',
    number: 2,
    category: 'setup',
    title: 'పాల నోట్‌బుక్ ఫోటోతో కస్టమర్ల ఇంపోర్ట్',
    subtitle: 'మీ పుస్తకం ఫోటో తీస్తే చాలు, AI పేర్లు లీటర్లు రాసేస్తుంది',
    englishLabel: 'Import from Milk Notebook Photo',
    duration: '20s',
    lang: 'te-IN',
    steps: [
      {
        id: 'photo-1',
        caption: 'నోట్‌బుక్ నుంచి తెచ్చుకోవడానికి Sheet బటన్ నొక్కండి',
        voiceText:
          'మీ దగ్గర Google Sheet లేకపోయినా పర్వాలేదండి, మీ పాల నోట్‌బుక్ నుంచే నేరుగా మొదలుపెట్టొచ్చు. ముందుగా పైన ఉన్న Sheet బటన్ మీద ట్యాప్ చేయండి.',
        audioSrc: 'guides-audio/scan-notebook-photo_0.mp3',
        targetSelector: '[data-tour="header-sheet"]',
        action: { tab: 'today', openModal: 'none' }
      },
      {
        id: 'photo-2',
        caption: 'Photo Scan లో మీ పాల పుస్తకం ఫోటో తీసి Import చేయండి',
        voiceText:
          'ఇక్కడ Photo Scan లోకి వెళ్లి, మీ పాల పుస్తకం పేజీని క్లియర్ గా ఫోటో తీయండి. మన AI ఆటోమేటిక్ గా పేర్లు, లీటర్లు, ఫోన్ నంబర్లు చదివి చూపిస్తుంది, ఒకసారి చూసుకుని ఒక్క ట్యాప్ తో Import చేసేయొచ్చు.',
        audioSrc: 'guides-audio/scan-notebook-photo_1.mp3',
        action: { tab: 'deliveries', openModal: 'sheet-photo' }
      }
    ]
  },
  {
    id: 'daily-delivery-adjust',
    number: 3,
    category: 'daily',
    title: 'రోజువారీ పాల డెలివరీ (అదనపు పాలు లేదా Off)',
    subtitle: 'రౌండ్స్ లో ఉన్నప్పుడే ఒక్క ట్యాప్ తో మార్పులు చేయండి',
    englishLabel: 'Daily Milk Delivery (+0.5L or Off)',
    duration: '28s',
    lang: 'te-IN',
    steps: [
      {
        id: 'del-1',
        caption: 'కిందున్న Deliveries ట్యాబ్ ఓపెన్ చేయండి',
        voiceText:
          'రోజూ పాలు పోసేటప్పుడు అందరి లెక్కలు మళ్లీ రాయాల్సిన అవసరం లేదండి. Deliveries ట్యాబ్ లో అందరి రెగ్యులర్ పాలు ముందే రెడీగా ఉంటాయి, మార్పులు ఉన్న ఇళ్ల దగ్గర మాత్రమే ట్యాప్ చేస్తే సరిపోతుంది.',
        audioSrc: 'guides-audio/daily-delivery-adjust_0.mp3',
        targetSelector: '[data-tour="nav-deliveries"]',
        action: { tab: 'deliveries', openModal: 'none' }
      },
      {
        id: 'del-2',
        caption: 'పేరు, ఫోన్ నంబర్ లేదా వీధి పేరుతో త్వరగా వెతకండి',
        voiceText:
          'ఏ కస్టమర్ నైనా త్వరగా వెతకాలంటే, పైన ఉన్న సెర్చ్ బాక్స్ లో వాళ్ల పేరు లేదా వీధి పేరు రెండు అక్షరాలు టైప్ చేయండి. కింద ఉన్న Buffalo, Cow లేదా Off బటన్లతో కూడా లిస్ట్ ఫిల్టర్ చేసుకోవచ్చు.',
        audioSrc: 'guides-audio/daily-delivery-adjust_1.mp3',
        targetSelector: '[data-tour="deliveries-search"]',
        action: { tab: 'deliveries', openModal: 'none' }
      },
      {
        id: 'del-3',
        caption: 'అర లీటర్ మార్చడానికి + / − లేదా Off బటన్ నొక్కండి',
        voiceText:
          'ఎవరికైనా అర లీటర్ ఎక్కువ లేదా తక్కువ పోస్తే, ప్లస్ లేదా మైనస్ బటన్ నొక్కండి. ఈరోజు పాలు వద్దన్న వాళ్లకి Off నొక్కితే చాలు, రోజు లెక్కలు, నెల బిల్లులు అన్నీ ఆటోమేటిక్ గా అప్‌డేట్ అయిపోతాయి!',
        audioSrc: 'guides-audio/daily-delivery-adjust_2.mp3',
        targetSelector: '[data-tour="deliveries-first-controls"]',
        action: { tab: 'deliveries', openModal: 'none' }
      }
    ]
  },
  {
    id: 'edit-delete-customer',
    number: 4,
    category: 'daily',
    title: 'కస్టమర్ వివరాలు మార్చడం, Pause లేదా Delete',
    subtitle: 'రెగ్యులర్ లీటర్లు, రేటు మార్చండి — పొరపాటున తీసేస్తే Undo ఉంది',
    englishLabel: 'Edit, Pause, or Delete a Customer',
    duration: '20s',
    lang: 'te-IN',
    steps: [
      {
        id: 'edit-1',
        caption: 'మార్పులు చేయాలంటే కస్టమర్ పేరు మీద ట్యాప్ చేయండి',
        voiceText:
          'ఏ కస్టమర్ వివరాలైనా మార్చాలంటే, వాళ్ల పేరు ఉన్న ఎడమ వైపు కార్డ్ మీద ట్యాప్ చేయండి. వెంటనే ఆ కస్టమర్ ఎడిట్ బాక్స్ కింద నుంచి ఓపెన్ అవుతుంది.',
        audioSrc: 'guides-audio/edit-delete-customer_0.mp3',
        targetSelector: '[data-tour="deliveries-first-card"]',
        action: { tab: 'deliveries', openModal: 'none' }
      },
      {
        id: 'edit-2',
        caption: 'లీటర్లు, రేటు మార్చండి లేదా Pause, Delete చేయండి',
        voiceText:
          'అందులో ఉదయం సాయంత్రం లీటర్లు, ప్రత్యేక రేటు మార్చుకోవచ్చు, ఊరెళ్లిన వాళ్లని Pause చేయొచ్చు, లేదా Delete చేసినా వెంటనే Undo తో వెనక్కి తెచ్చుకోవచ్చు. కొత్త కస్టమర్ ని చేర్చాలంటే పైన ఉన్న ప్లస్ Add బటన్ వాడండి.',
        audioSrc: 'guides-audio/edit-delete-customer_1.mp3',
        targetSelector: '[data-tour="deliveries-add-btn"]',
        action: { tab: 'deliveries', openModal: 'none' }
      }
    ]
  },
  {
    id: 'yield-and-close-session',
    number: 5,
    category: 'daily',
    title: 'ఫామ్ పాల లెక్క & సెషన్ క్లోజ్ చేయడం',
    subtitle: 'ఉదయం, సాయంత్రం లెక్కలు సేవ్ చేసి తర్వాతి సెషన్ కి వెళ్లండి',
    englishLabel: 'Log Farm Yield & Close Session',
    duration: '20s',
    lang: 'te-IN',
    steps: [
      {
        id: 'yield-1',
        caption: 'పిండిన పాల లీటర్లు వేయడానికి Log Yield నొక్కండి',
        voiceText:
          'ఫామ్ లో పాలు పిండగానే, ఇక్కడ ఉన్న Log Yield బటన్ మీద ట్యాప్ చేయండి. గేదె, ఆవు పాలు మొత్తం ఎన్ని లీటర్లు వచ్చాయో వేస్తే, అందులో ఎంత పాలు పోశామో గోల్డ్ రింగ్ లో క్లియర్ గా కనిపిస్తుంది.',
        audioSrc: 'guides-audio/yield-and-close-session_0.mp3',
        targetSelector: '[data-tour="today-log-yield"]',
        action: { tab: 'today', openModal: 'none' }
      },
      {
        id: 'yield-2',
        caption: 'రౌండ్స్ అయ్యాక Quick Close తో సెషన్ సేవ్ చేయండి',
        voiceText:
          'ఉదయం లేదా సాయంత్రం పాల డెలివరీ అంతా అయిపోయాక, Quick Close మీద ట్యాప్ చేయండి లేదా స్లైడ్ చేయండి. ఈరోజు లెక్కంతా Money లోని Sheets లో సేఫ్ గా సేవ్ అయిపోయి, తర్వాతి సెషన్ కి రెడీ అవుతుంది.',
        audioSrc: 'guides-audio/yield-and-close-session_1.mp3',
        targetSelector: '[data-tour="today-close-session"]',
        action: { tab: 'today', openModal: 'none' }
      }
    ]
  },
  {
    id: 'whatsapp-monthly-bills',
    number: 6,
    category: 'billing',
    title: 'నెలవారీ WhatsApp బిల్లులు పంపడం',
    subtitle: 'UPI, PhonePe వివరాలతో అందరికీ క్లీన్ బిల్లులు పంపండి',
    englishLabel: 'Send Monthly WhatsApp Bills',
    duration: '22s',
    lang: 'te-IN',
    steps: [
      {
        id: 'bill-1',
        caption: 'Money → Bills లో Send All Bills on WhatsApp నొక్కండి',
        voiceText:
          'నెల చివర్లో ఒక్కొక్కరికి బిల్లులు రాసే కష్టం ఇక లేదండి! Money లోని Bills దగ్గర Send All Bills on WhatsApp నొక్కితే, మీ UPI, PhonePe నంబర్ తో సహా అందరి బిల్లులు వరుసగా WhatsApp లో రెడీ అయిపోతాయి.',
        audioSrc: 'guides-audio/whatsapp-monthly-bills_0.mp3',
        targetSelector: '[data-tour="money-bills-queue"]',
        action: { tab: 'money', subTab: 'bills', openModal: 'none' }
      },
      {
        id: 'bill-2',
        caption: 'బిల్లు చూడటానికి లేదా Mark Paid చేయడానికి ట్యాప్ చేయండి',
        voiceText:
          'ఏ కస్టమర్ బిల్లునైనా ముందే చూసుకోవాలంటే వాళ్ల పేరు మీద ట్యాప్ చేయండి. పంపే ముందు ఏదైనా మార్చుకోవచ్చు, వాళ్లు డబ్బులు కట్టగానే అక్కడే Mark Paid నొక్కితే ఖాతా క్లియర్ అయిపోతుంది.',
        audioSrc: 'guides-audio/whatsapp-monthly-bills_1.mp3',
        targetSelector: '[data-tour="money-first-bill"]',
        action: { tab: 'money', subTab: 'bills', openModal: 'none' }
      }
    ]
  },
  {
    id: 'expenses-income-balance',
    number: 7,
    category: 'billing',
    title: 'ఫామ్ ఖర్చులు, అదనపు ఆదాయం & CSV రిపోర్ట్',
    subtitle: 'దాణా, గడ్డి ఖర్చులు, నెయ్యి అమ్మకాలు & Net Balance చూడండి',
    englishLabel: 'Expenses, Extra Income & CSV',
    duration: '22s',
    lang: 'te-IN',
    steps: [
      {
        id: 'bal-1',
        caption: 'ఖర్చులకు Expense, అదనపు ఆదాయానికి Income నొక్కండి',
        voiceText:
          'ఇక్కడ మీ పాల అమ్మకాలు, అదనపు ఆదాయం, ఖర్చులు అన్నీ పోను మిగిలిన Net Balance ఎప్పటికప్పుడు కనిపిస్తుంది. దాణా, గడ్డి, డాక్టర్ ఖర్చులకు Expense నొక్కండి, నెయ్యి లేదా ఎరువు అమ్మకాలకు Income లో వేసుకోవచ్చు.',
        audioSrc: 'guides-audio/expenses-income-balance_0.mp3',
        targetSelector: '[data-tour="money-balance-hero"]',
        action: { tab: 'money', subTab: 'balance', openModal: 'none' }
      },
      {
        id: 'bal-2',
        caption: 'తేదీ ఎంచుకుని డౌన్‌లోడ్ ఐకాన్ తో CSV ఫైల్ తీసుకోండి',
        voiceText:
          'మీకు ఎప్పుడైనా మొత్తం లెక్కలు ఎక్సెల్ షీట్ లా కావాలంటే, ఇక్కడ రోజు లేదా తేదీ ఎంచుకోండి. పక్కనున్న డౌన్‌లోడ్ ఐకాన్ నొక్కితే చాలు, క్లీన్ గా CSV ఫైల్ మీ ఫోన్ లోకి సేవ్ అయిపోతుంది.',
        audioSrc: 'guides-audio/expenses-income-balance_1.mp3',
        targetSelector: '[data-tour="money-csv-btn"]',
        action: { tab: 'money', subTab: 'balance', openModal: 'none' }
      }
    ]
  },
  {
    id: 'deworming-vaccine-reminders',
    number: 8,
    category: 'herd',
    title: 'నట్టల మందు & టీకాల రిమైండర్లు',
    subtitle: 'దూడలకు నెలకొకసారి, తల్లులకు 3 నెలలకొకసారి ఆటో రిమైండర్',
    englishLabel: 'Deworming & Vaccination Reminders',
    duration: '22s',
    lang: 'te-IN',
    steps: [
      {
        id: 'herd-1',
        caption: 'Herd లో Batch Deworm నొక్కి ఒకేసారి అన్ని పశువులకు వేయండి',
        voiceText:
          'పశువులకు నట్టల మందు గానీ టీకా గానీ వేసిన తేదీలు ఇక మర్చిపోయే పనే లేదండి. Herd లో ఉన్న Batch Deworm బటన్ నొక్కి దూడల్ని, తల్లి పశువుల్ని ఒకేసారి సెలెక్ట్ చేస్తే, తర్వాతి నెల, మూడు నెలల రిమైండర్లు ఆటోమేటిక్ గా సెట్ అయిపోతాయి.',
        audioSrc: 'guides-audio/deworming-vaccine-reminders_0.mp3',
        targetSelector: '[data-tour="herd-batch-btn"]',
        action: { tab: 'herd', subTab: 'cattle', openModal: 'none' }
      },
      {
        id: 'herd-2',
        caption: 'పశువు కార్డు మీదే Reschedule లేదా Done ట్యాప్ చేయండి',
        voiceText:
          'ప్రతి పశువు కార్డు మీద ఏ మందు, ఏ తేదీన వేయాలో క్లియర్ గా కనిపిస్తుంది. తేదీ మార్చాలంటే Reschedule నొక్కండి, మందు వేశాక Done నొక్కితే తర్వాతి సైకిల్ కి ఆటోమేటిక్ గా వెళ్లిపోతుంది.',
        audioSrc: 'guides-audio/deworming-vaccine-reminders_1.mp3',
        targetSelector: '[data-tour="herd-first-card"]',
        action: { tab: 'herd', subTab: 'cattle', openModal: 'none' }
      }
    ]
  },
  {
    id: 'vet-meds-dose-calculator',
    number: 9,
    category: 'herd',
    title: '16 పశువుల మందులు & బరువు డోస్ క్యాలిక్యులేటర్',
    subtitle: 'జ్వరం, ఉబ్బరం మందుల వివరాలు & బరువు బట్టి సరైన డోస్',
    englishLabel: '16 Vet Meds & Dose Calculator',
    duration: '22s',
    lang: 'te-IN',
    steps: [
      {
        id: 'med-1',
        caption: 'Meds ట్యాబ్ లో రోగం లేదా మందు పేరుతో వెతకండి',
        voiceText:
          'పశువుకి జ్వరం, ఉబ్బరం లేదా నట్టల సమస్య వచ్చినప్పుడు, Meds ట్యాబ్ లో 16 ముఖ్యమైన మందుల వివరాలు రెడీగా ఉంటాయి. పెద్ద పశువుకి, దూడకి ఎంత డోస్ వేయాలో చూసుకోవచ్చు, మీ డాక్టర్ రాసిన మందుల్ని కూడా ఇందులో చేర్చుకోవచ్చు.',
        audioSrc: 'guides-audio/vet-meds-dose-calculator_0.mp3',
        targetSelector: '[data-tour="herd-tabs"]',
        action: { tab: 'herd', subTab: 'medicines', openModal: 'none' }
      },
      {
        id: 'med-2',
        caption: 'Deworm లో పశువు బరువు వేస్తే సరైన డోస్ వస్తుంది',
        voiceText:
          'మందు ఎంత ఎంఎల్ వేయాలో సందేహం ఉంటే, Deworm ట్యాబ్ లోకి రండి. దూడ లేదా గేదె బరువు కిలోల్లో వేస్తే చాలు, తాగించే మందు ఎంత, ఇంజెక్షన్ ఎంత అనేది సెకనులో లెక్కేసి చూపిస్తుంది.',
        audioSrc: 'guides-audio/vet-meds-dose-calculator_1.mp3',
        targetSelector: '[data-tour="herd-dose-calc"]',
        action: { tab: 'herd', subTab: 'deworm', openModal: 'none' }
      }
    ]
  },
  {
    id: 'telugu-voice-ai-orb',
    number: 10,
    category: 'ai',
    title: 'తెలుగులో మాట్లాడండి లేదా బిల్లు ఫోటో తీయండి (AI)',
    subtitle: 'టైప్ చేయకుండానే వాయిస్ తో ఎంట్రీలు & మందుల సందేహాలు',
    englishLabel: 'Telugu Voice AI & Bill Scanner',
    duration: '24s',
    lang: 'te-IN',
    steps: [
      {
        id: 'ai-1',
        caption: 'ఏ స్క్రీన్ నుంచైనా మధ్యలో ఉన్న గోల్డ్ Mic నొక్కండి',
        voiceText:
          'చేతులు ఖాళీ లేనప్పుడు టైప్ చేయాల్సిన పనే లేదండి, ఏ స్క్రీన్ లో ఉన్నా మధ్యలో ఉన్న గోల్డ్ Mic బటన్ నొక్కండి. రవి గారికి ఈరోజు పాలు వద్దు, దాణా ఖర్చు రెండు వేల ఐదు వందలు, లేదా జ్వరానికి ఏ మందు అని తెలుగులో మాట్లాడినా, షాప్ బిల్లు ఫోటో తీసినా చాలు!',
        audioSrc: 'guides-audio/telugu-voice-ai-orb_0.mp3',
        targetSelector: '[data-tour="nav-ai-orb"]',
        action: { tab: 'today', openModal: 'none' }
      },
      {
        id: 'ai-2',
        caption: 'AI చూపించిన వివరాలు చూసుకుని Confirm & Save నొక్కండి',
        voiceText:
          'కంగారు పడకండి, యాప్ ఏదీ మీకు తెలియకుండా సేవ్ చేయదు. మన MS Farms AI ముందుగా క్లియర్ గా కార్డు చూపిస్తుంది, అందులో అన్నీ కరెక్ట్ గా ఉన్నాయో లేదో చూసుకుని Confirm & Save నొక్కితేనే సేవ్ అవుతుంది, అది కూడా ఎప్పుడైనా Undo చేసుకోవచ్చు!',
        audioSrc: 'guides-audio/telugu-voice-ai-orb_1.mp3',
        action: { tab: 'today', openModal: 'ai' }
      }
    ]
  }
];
