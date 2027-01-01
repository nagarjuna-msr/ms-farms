import type { TabId } from '../types';

export type DemoCategory = 'setup' | 'daily' | 'billing' | 'herd' | 'ai';

export interface GuidedTourStep {
  tab: TabId;
  subTab?: string;
  openModal?: 'none' | 'sheet-link' | 'sheet-paste' | 'sheet-photo' | 'yield' | 'ai' | 'settings';
  targetSelector?: string;
  title: string;
  instruction: string;
  badge?: string;
}

export interface GuidedDemo {
  id: string;
  number: number;
  category: DemoCategory;
  title: string;
  subtitle: string;
  duration: string;
  steps: GuidedTourStep[];
}

export const GUIDED_DEMOS: GuidedDemo[] = [
  {
    id: 'import-google-sheet',
    number: 1,
    category: 'setup',
    title: 'Import All Customers from Google Sheet',
    subtitle: 'Bring 50–100 customers in 30 seconds without typing',
    duration: '20s',
    steps: [
      {
        tab: 'today',
        openModal: 'none',
        targetSelector: '[data-tour="header-sheet"]',
        badge: 'Step 1 · Start Here',
        title: 'Tap "Sheet" in the top bar',
        instruction: 'Open Quick Import anytime from the Sheet button at the top-right.'
      },
      {
        tab: 'deliveries',
        openModal: 'sheet-link',
        badge: 'Step 2 · Link Your Sheet',
        title: 'Share & paste your Google Sheet link',
        instruction: 'In Google Sheets tap Share → "Anyone with the link (Viewer)", paste the link here, and tap Load. All rows appear in the preview below.'
      },
      {
        tab: 'deliveries',
        openModal: 'sheet-link',
        badge: 'Step 3 · Choose Mode & Import',
        title: 'Pick "Replace List" or "Update & Add"',
        instruction: 'Pick "Replace List" to replace sample data with your real customers, then tap the green Import button. Every customer opens directly in Deliveries!'
      }
    ]
  },
  {
    id: 'scan-notebook-photo',
    number: 2,
    category: 'setup',
    title: 'Import from Milk Notebook Photo',
    subtitle: 'Snap your handwritten register — AI reads all names & liters',
    duration: '15s',
    steps: [
      {
        tab: 'today',
        openModal: 'none',
        targetSelector: '[data-tour="header-sheet"]',
        badge: 'Step 1 · Open Import',
        title: 'Tap the Sheet button',
        instruction: 'No Google Sheet? You can start straight from your paper milk notebook.'
      },
      {
        tab: 'deliveries',
        openModal: 'sheet-photo',
        badge: 'Step 2 · Snap Photo',
        title: 'Switch to "Photo Scan" & take a photo',
        instruction: 'Tap "Take / Upload Register Photo". AI extracts customer names, buffalo/cow liters & phone numbers into checkboxes so you review and import in 1 tap.'
      }
    ]
  },
  {
    id: 'daily-delivery-adjust',
    number: 3,
    category: 'daily',
    title: 'Daily Milk Delivery (+0.5L or Off)',
    subtitle: 'Mark extra milk or customer off in 1 tap during rounds',
    duration: '20s',
    steps: [
      {
        tab: 'deliveries',
        openModal: 'none',
        targetSelector: '[data-tour="nav-deliveries"]',
        badge: 'Step 1 · Deliveries Tab',
        title: 'Open the Deliveries tab',
        instruction: 'All active homes start pre-filled with their regular Morning or Evening milk — you only tap the few changes!'
      },
      {
        tab: 'deliveries',
        openModal: 'none',
        targetSelector: '[data-tour="deliveries-search"]',
        badge: 'Step 2 · Find Fast',
        title: 'Search by name, phone, or street',
        instruction: 'Type a few letters or filter by Buffalo, Cow, or Off using the chips right below.'
      },
      {
        tab: 'deliveries',
        openModal: 'none',
        targetSelector: '[data-tour="deliveries-first-controls"]',
        badge: 'Step 3 · 1-Tap Adjust',
        title: 'Tap − / + for 0.5L or tap "Off"',
        instruction: 'Adjust extra milk with + or mark a customer Off today. Today’s totals and month-end bills update automatically!'
      }
    ]
  },
  {
    id: 'edit-delete-customer',
    number: 4,
    category: 'daily',
    title: 'Edit, Pause, or Delete a Customer',
    subtitle: 'Change regular liters, custom rate, or delete with instant Undo',
    duration: '20s',
    steps: [
      {
        tab: 'deliveries',
        openModal: 'none',
        targetSelector: '[data-tour="deliveries-first-card"]',
        badge: 'Step 1 · Tap Customer Name',
        title: 'Tap any customer’s name',
        instruction: 'Tapping the left side of any row opens the Customer Edit Drawer.'
      },
      {
        tab: 'deliveries',
        openModal: 'none',
        targetSelector: '[data-tour="deliveries-add-btn"]',
        badge: 'Step 2 · Edit, Pause, or Delete',
        title: 'Update liters, Pause, or Delete safely',
        instruction: 'Inside the drawer you can change Morning/Evening regular liters, set a custom ₹/L rate, Pause delivery temporarily, or Delete Customer (with instant Undo!). Use + Add here for new homes.'
      }
    ]
  },
  {
    id: 'yield-and-close-session',
    number: 5,
    category: 'daily',
    title: 'Log Farm Yield & Close Morning/Evening',
    subtitle: 'Save today’s session sheet and advance to the next session',
    duration: '20s',
    steps: [
      {
        tab: 'today',
        openModal: 'none',
        targetSelector: '[data-tour="today-log-yield"]',
        badge: 'Step 1 · Log Collected Milk',
        title: 'Tap "+ Log Yield" on the Hero card',
        instruction: 'Enter total Buffalo & Cow liters collected from the farm — the gold progress ring shows % delivered vs collected.'
      },
      {
        tab: 'today',
        openModal: 'none',
        targetSelector: '[data-tour="today-close-session"]',
        badge: 'Step 2 · Close & Save Sheet',
        title: 'Slide or tap "Quick Close"',
        instruction: 'At the end of Morning or Evening rounds, close the session to archive a permanent sheet in Money → Sheets and switch to the next session.'
      }
    ]
  },
  {
    id: 'whatsapp-monthly-bills',
    number: 6,
    category: 'billing',
    title: 'Send Monthly WhatsApp Bills',
    subtitle: 'Send clean bills with UPI & PhonePe to every customer fast',
    duration: '25s',
    steps: [
      {
        tab: 'money',
        subTab: 'bills',
        openModal: 'none',
        targetSelector: '[data-tour="money-bills-queue"]',
        badge: 'Step 1 · Send All Queue',
        title: 'Tap "Send All Bills on WhatsApp"',
        instruction: 'Sends bills one by one (1/75 → 2/75 → ...) with pre-filled WhatsApp text and your saved UPI ID + PhonePe number.'
      },
      {
        tab: 'money',
        subTab: 'bills',
        openModal: 'none',
        targetSelector: '[data-tour="money-first-bill"]',
        badge: 'Step 2 · Preview or Mark Paid',
        title: 'Tap any customer bill to expand',
        instruction: 'Tap a customer row to preview/edit the bill message before sending, or tap "Mark Paid" when they pay cash/UPI.'
      }
    ]
  },
  {
    id: 'expenses-income-balance',
    number: 7,
    category: 'billing',
    title: 'Log Farm Expenses, Extra Income & CSV',
    subtitle: 'Track Feed, Fodder, Ghee/Manure sales and live Net Balance',
    duration: '20s',
    steps: [
      {
        tab: 'money',
        subTab: 'balance',
        openModal: 'none',
        targetSelector: '[data-tour="money-balance-hero"]',
        badge: 'Step 1 · Live Net Balance',
        title: 'Auto Milk Sales + Extra Income − Expenses',
        instruction: 'Tap "− Expense" for Feed, Fodder, or Vet bills, and "+ Income" for Ghee, Manure, or Calf sales.'
      },
      {
        tab: 'money',
        subTab: 'balance',
        openModal: 'none',
        targetSelector: '[data-tour="money-csv-btn"]',
        badge: 'Step 2 · Download Excel / CSV',
        title: 'Export clean reports anytime',
        instruction: 'Filter by All Days, Today, or any specific date — then tap the download icon to export a CSV spreadsheet.'
      }
    ]
  },
  {
    id: 'deworming-vaccine-reminders',
    number: 8,
    category: 'herd',
    title: 'Deworming & Vaccination Reminders',
    subtitle: 'Auto 1-month calf & 3-month mother cycles + Batch logging',
    duration: '25s',
    steps: [
      {
        tab: 'herd',
        subTab: 'cattle',
        openModal: 'none',
        targetSelector: '[data-tour="herd-batch-btn"]',
        badge: 'Step 1 · Batch Deworm / Vac',
        title: 'Log multiple animals in 1 shot',
        instruction: 'Tap "Batch Deworm / Vac" to select Calves 1–5 + Mothers on Nov 15 — next reminders automatically set for Dec 15 (calves) & Feb 15 (mothers)!'
      },
      {
        tab: 'herd',
        subTab: 'cattle',
        openModal: 'none',
        targetSelector: '[data-tour="herd-first-card"]',
        badge: 'Step 2 · 1-Tap Done or Reschedule',
        title: 'Reschedule or mark Done right on the card',
        instruction: 'Every cattle card shows the exact due date and medicine. Tap "Reschedule" to move a reminder or "✓ Done" to advance to the next cycle.'
      }
    ]
  },
  {
    id: 'vet-meds-dose-calculator',
    number: 9,
    category: 'herd',
    title: '16 Vet Medicines & Weight Dose Calculator',
    subtitle: 'Instant fever/bloat/deworming reference + kg-to-ml calculator',
    duration: '20s',
    steps: [
      {
        tab: 'herd',
        subTab: 'medicines',
        openModal: 'none',
        targetSelector: '[data-tour="herd-tabs"]',
        badge: 'Step 1 · 16 Core Vet Medicines',
        title: 'Search medicines by symptom or name',
        instruction: 'Browse all 16 pre-loaded veterinary medicines with exact Cause, Usage, Adult Dose, and Calf Dose — or add your own vet medicines.'
      },
      {
        tab: 'herd',
        subTab: 'deworm',
        openModal: 'none',
        targetSelector: '[data-tour="herd-dose-calc"]',
        badge: 'Step 2 · Weight Dose Calculator',
        title: 'Enter animal weight (kg) → instant ml dose',
        instruction: 'Type calf or buffalo body weight in kg to calculate exact Oral Liquid ml and SC Injection ml instantly.'
      }
    ]
  },
  {
    id: 'telugu-voice-ai-orb',
    number: 10,
    category: 'ai',
    title: 'Speak in Telugu or Scan Shop Bills (AI)',
    subtitle: 'Hands-free Telugu voice updates + instant ₹0 medicine Q&A',
    duration: '20s',
    steps: [
      {
        tab: 'today',
        openModal: 'none',
        targetSelector: '[data-tour="nav-ai-orb"]',
        badge: 'Step 1 · Center Gold Mic Orb',
        title: 'Tap the Gold Mic button from any screen',
        instruction: 'Speak naturally in Telugu ("రవి గారికి ఈరోజు పాలు వద్దు", "దాణా ఖర్చు 2500", "జ్వరం కి ఏ మందు?") or snap a feed shop bill.'
      },
      {
        tab: 'today',
        openModal: 'ai',
        badge: 'Step 2 · Review & Confirm',
        title: 'AI prepares the update — you stay in control',
        instruction: 'Nothing saves blindly: MS Farms AI shows a clear confirmation card where you can tweak values and tap Confirm & Save (always Undoable!).'
      }
    ]
  }
];
