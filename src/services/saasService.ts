import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type DocumentData,
  type UpdateData
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { AccessPlan, AccessRequest, AccessStatus, AdminRecord, SaasConfig } from '../types';
import { getFirestoreDb } from './firebaseSync';

const LOCAL_SAAS_CFG_KEY = 'ms_farms_local_saas_cfg_v1';
const LOCAL_DEMO_REQUESTS_KEY = 'ms_farms_local_demo_requests_v1';

export const DEFAULT_SAAS_CONFIG: SaasConfig = {
  monthlyPrice: 299,
  yearlyPrice: 2999,
  trialDays: 7,
  requirePreApproval: false,
  upiId: 'msfarms@ybl',
  upiPayeeName: 'MS Farms',
  supportWhatsApp: '',
  masterSheetCopyUrl: '',
  currency: 'INR',
  updatedAt: new Date().toISOString()
};

const DAY_MS = 24 * 60 * 60 * 1000;

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function normalizeAccessRequest(uid: string, raw: Record<string, unknown>): AccessRequest {
  return {
    uid: String(raw.uid || uid),
    email: String(raw.email || ''),
    displayName: String(raw.displayName || 'Farm Owner'),
    farmName: String(raw.farmName || 'My Dairy Farm'),
    phone: String(raw.phone || ''),
    status: (raw.status as AccessStatus) || 'pending',
    plan: (raw.plan as AccessPlan) || 'trial',
    createdAt: String(raw.createdAt || new Date().toISOString()),
    trialStartedAt: raw.trialStartedAt ? String(raw.trialStartedAt) : undefined,
    expiresAtMs: toMillis(raw.expiresAt ?? raw.expiresAtMs),
    paymentUtr: raw.paymentUtr ? String(raw.paymentUtr) : undefined,
    paymentNote: raw.paymentNote ? String(raw.paymentNote) : undefined,
    paymentSubmittedAt: raw.paymentSubmittedAt ? String(raw.paymentSubmittedAt) : undefined,
    assignedSheetUrl: raw.assignedSheetUrl ? String(raw.assignedSheetUrl) : undefined,
    adminNote: raw.adminNote ? String(raw.adminNote) : undefined,
    updatedAt: String(raw.updatedAt || new Date().toISOString())
  };
}

// =============================================================================
// LOCAL FALLBACK STORAGE (FOR DEMO ADMIN PREVIEW BEFORE FIREBASE IS LINKED)
// =============================================================================
export function loadLocalSaasConfig(): SaasConfig {
  try {
    const raw = localStorage.getItem(LOCAL_SAAS_CFG_KEY);
    if (raw) {
      return { ...DEFAULT_SAAS_CONFIG, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SAAS_CONFIG;
}

export function saveLocalSaasConfig(cfg: SaasConfig): void {
  try {
    localStorage.setItem(LOCAL_SAAS_CFG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function loadLocalDemoRequests(): AccessRequest[] {
  try {
    const raw = localStorage.getItem(LOCAL_DEMO_REQUESTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  const now = Date.now();
  return [
    {
      uid: 'demo-farm-1',
      email: 'abhay.dairy@gmail.com',
      displayName: 'Abhay Reddy',
      farmName: 'Sri Lakshmi Dairy Farm',
      phone: '9848012345',
      status: 'pending',
      plan: 'trial',
      createdAt: new Date(now - 2 * 3600 * 1000).toISOString(),
      expiresAtMs: now + 7 * DAY_MS,
      paymentUtr: '412895632014',
      paymentNote: 'Paid ₹299 via PhonePe for Monthly Plan',
      paymentSubmittedAt: new Date(now - 40 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 40 * 60 * 1000).toISOString()
    },
    {
      uid: 'demo-farm-2',
      email: 'ramesh.goud.farms@gmail.com',
      displayName: 'Ramesh Goud',
      farmName: 'Balaji Buffalo Farm',
      phone: '9848099887',
      status: 'trial',
      plan: 'trial',
      createdAt: new Date(now - 4 * DAY_MS).toISOString(),
      trialStartedAt: new Date(now - 4 * DAY_MS).toISOString(),
      expiresAtMs: now + 3 * DAY_MS,
      updatedAt: new Date(now - 4 * DAY_MS).toISOString()
    },
    {
      uid: 'demo-farm-3',
      email: 'srinivas.milk@gmail.com',
      displayName: 'Srinivas Rao',
      farmName: 'Venkateswara Dairy',
      phone: '9848077665',
      status: 'approved',
      plan: 'yearly',
      createdAt: new Date(now - 20 * DAY_MS).toISOString(),
      expiresAtMs: now + 345 * DAY_MS,
      assignedSheetUrl: '',
      updatedAt: new Date(now - 18 * DAY_MS).toISOString()
    }
  ];
}

export function saveLocalDemoRequests(list: AccessRequest[]): void {
  try {
    localStorage.setItem(LOCAL_DEMO_REQUESTS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

// =============================================================================
// ACCESS EVALUATION HELPER
// =============================================================================
export interface AccessEvaluation {
  active: boolean;
  reason: 'admin' | 'trial' | 'approved' | 'pending' | 'expired' | 'suspended';
  daysLeft: number;
}

export function evaluateAccess(req: AccessRequest | null, isAdmin: boolean): AccessEvaluation {
  if (isAdmin) {
    return { active: true, reason: 'admin', daysLeft: 9999 };
  }
  if (!req) {
    return { active: false, reason: 'pending', daysLeft: 0 };
  }
  if (req.status === 'suspended') {
    return { active: false, reason: 'suspended', daysLeft: 0 };
  }
  if (req.status === 'pending') {
    return { active: false, reason: 'pending', daysLeft: 0 };
  }
  if (req.plan === 'lifetime' && req.status === 'approved') {
    return { active: true, reason: 'approved', daysLeft: 9999 };
  }
  const remainingMs = req.expiresAtMs - Date.now();
  const daysLeft = Math.max(0, Math.ceil(remainingMs / DAY_MS));
  if (remainingMs <= 0) {
    return { active: false, reason: 'expired', daysLeft: 0 };
  }
  return {
    active: true,
    reason: req.status === 'trial' ? 'trial' : 'approved',
    daysLeft
  };
}

// =============================================================================
// FIRESTORE SAAS CONFIG & ADMIN CHECKS
// =============================================================================
export function subscribeSaasConfig(cb: (cfg: SaasConfig) => void): () => void {
  const db = getFirestoreDb();
  if (!db) {
    cb(loadLocalSaasConfig());
    return () => {};
  }
  const ref = doc(db, 'appConfig', 'saas');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const merged = { ...DEFAULT_SAAS_CONFIG, ...(snap.data() as Partial<SaasConfig>) };
        saveLocalSaasConfig(merged);
        cb(merged);
      } else {
        cb(loadLocalSaasConfig());
      }
    },
    () => {
      cb(loadLocalSaasConfig());
    }
  );
}

export async function saveSaasConfig(cfg: SaasConfig): Promise<void> {
  const next: SaasConfig = {
    ...cfg,
    monthlyPrice: Math.max(0, Math.round(cfg.monthlyPrice)),
    yearlyPrice: Math.max(0, Math.round(cfg.yearlyPrice)),
    trialDays: Math.max(0, Math.min(365, Math.round(cfg.trialDays))),
    upiId: cfg.upiId.trim(),
    upiPayeeName: cfg.upiPayeeName.trim() || 'MS Farms',
    supportWhatsApp: cfg.supportWhatsApp.replace(/[^\d+]/g, ''),
    masterSheetCopyUrl: cfg.masterSheetCopyUrl.trim(),
    currency: 'INR',
    updatedAt: new Date().toISOString()
  };
  saveLocalSaasConfig(next);
  const db = getFirestoreDb();
  if (!db) return;
  await setDoc(doc(db, 'appConfig', 'saas'), next, { merge: true });
}

export async function checkIsAdminEmail(email?: string | null): Promise<boolean> {
  if (!email) return false;
  const db = getFirestoreDb();
  if (!db) return false;
  try {
    const snap = await getDoc(doc(db, 'appAdmins', email.toLowerCase().trim()));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function listAdminRecords(): Promise<AdminRecord[]> {
  const db = getFirestoreDb();
  if (!db) return [];
  const snaps = await getDocs(collection(db, 'appAdmins'));
  return snaps.docs.map((d) => ({
    email: d.id,
    role: (d.data().role as 'superadmin' | 'admin') || 'admin',
    addedAt: String(d.data().addedAt || ''),
    addedBy: d.data().addedBy ? String(d.data().addedBy) : undefined
  }));
}

export async function addAdminEmail(email: string, addedBy: string): Promise<void> {
  const db = getFirestoreDb();
  const clean = email.toLowerCase().trim();
  if (!db || !clean || !clean.includes('@')) return;
  await setDoc(doc(db, 'appAdmins', clean), {
    role: 'admin',
    addedAt: new Date().toISOString(),
    addedBy
  });
}

export async function removeAdminEmail(email: string): Promise<void> {
  const db = getFirestoreDb();
  const clean = email.toLowerCase().trim();
  if (!db || !clean) return;
  await deleteDoc(doc(db, 'appAdmins', clean));
}

// =============================================================================
// FIRESTORE ACCESS REQUESTS (USER & ADMIN)
// =============================================================================
export function subscribeMyAccess(uid: string, cb: (req: AccessRequest | null) => void): () => void {
  const db = getFirestoreDb();
  if (!db) {
    cb(null);
    return () => {};
  }
  const ref = doc(db, 'accessRequests', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        cb(null);
        return;
      }
      cb(normalizeAccessRequest(uid, snap.data() as Record<string, unknown>));
    },
    () => cb(null)
  );
}

export async function ensureInitialAccessRequest(
  user: User,
  cfg: SaasConfig,
  farmName?: string,
  phone?: string
): Promise<AccessRequest | null> {
  const db = getFirestoreDb();
  if (!db) return null;

  const ref = doc(db, 'accessRequests', user.uid);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    return normalizeAccessRequest(user.uid, existing.data() as Record<string, unknown>);
  }

  const nowIso = new Date().toISOString();
  const safeTrialDays = Math.max(1, Math.min(30, cfg.trialDays || 7));
  const initialStatus: AccessStatus = cfg.requirePreApproval ? 'pending' : 'trial';
  const expiresAtMs = cfg.requirePreApproval ? Date.now() : Date.now() + safeTrialDays * DAY_MS;

  const payload = {
    uid: user.uid,
    email: (user.email || '').toLowerCase(),
    displayName: user.displayName || 'Farm Owner',
    farmName: (farmName || `${user.displayName?.split(' ')[0] || 'My'} Dairy Farm`).slice(0, 80),
    phone: (phone || '').replace(/[^\d+]/g, '').slice(0, 20),
    status: initialStatus,
    plan: 'trial' as AccessPlan,
    createdAt: nowIso,
    trialStartedAt: nowIso,
    expiresAt: Timestamp.fromMillis(expiresAtMs),
    updatedAt: nowIso
  };

  await setDoc(ref, payload);
  return normalizeAccessRequest(user.uid, payload);
}

export async function submitOwnerPaymentProof(
  uid: string,
  input: { farmName: string; phone: string; paymentUtr: string; paymentNote: string }
): Promise<void> {
  const db = getFirestoreDb();
  if (!db) return;
  const nowIso = new Date().toISOString();
  await updateDoc(doc(db, 'accessRequests', uid), {
    farmName: input.farmName.trim().slice(0, 80) || 'My Dairy Farm',
    phone: input.phone.replace(/[^\d+]/g, '').slice(0, 20),
    paymentUtr: input.paymentUtr.trim().slice(0, 40),
    paymentNote: input.paymentNote.trim().slice(0, 240),
    paymentSubmittedAt: nowIso,
    updatedAt: nowIso
  });
}

export function subscribeAllAccessRequests(cb: (list: AccessRequest[]) => void): () => void {
  const db = getFirestoreDb();
  if (!db) {
    cb(loadLocalDemoRequests());
    return () => {};
  }
  const q = query(collection(db, 'accessRequests'), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snaps) => {
      cb(snaps.docs.map((d) => normalizeAccessRequest(d.id, d.data() as Record<string, unknown>)));
    },
    () => cb([])
  );
}

export async function adminUpdateFarmAccess(
  uid: string,
  patch: {
    status?: AccessStatus;
    plan?: AccessPlan;
    expiresAtMs?: number;
    assignedSheetUrl?: string;
    adminNote?: string;
  }
): Promise<void> {
  const db = getFirestoreDb();
  const nowIso = new Date().toISOString();

  if (!db) {
    const list = loadLocalDemoRequests().map((r) =>
      r.uid === uid
        ? {
            ...r,
            ...patch,
            expiresAtMs: patch.expiresAtMs ?? r.expiresAtMs,
            updatedAt: nowIso
          }
        : r
    );
    saveLocalDemoRequests(list);
    return;
  }

  const updatePayload: UpdateData<DocumentData> = {
    updatedAt: nowIso
  };
  if (patch.status !== undefined) updatePayload.status = patch.status;
  if (patch.plan !== undefined) updatePayload.plan = patch.plan;
  if (patch.expiresAtMs !== undefined) updatePayload.expiresAt = Timestamp.fromMillis(patch.expiresAtMs);
  if (patch.assignedSheetUrl !== undefined) updatePayload.assignedSheetUrl = patch.assignedSheetUrl.trim();
  if (patch.adminNote !== undefined) updatePayload.adminNote = patch.adminNote.trim().slice(0, 300);

  await updateDoc(doc(db, 'accessRequests', uid), updatePayload);
}

// =============================================================================
// UPI & LIVE GOOGLE SHEET FETCH HELPERS
// =============================================================================
export function buildUpiPaymentUri(upiId: string, payeeName: string, amount: number, note: string): string {
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: payeeName.trim() || 'MS Farms',
    am: String(Math.max(1, Math.round(amount))),
    cu: 'INR',
    tn: note.slice(0, 60)
  });
  return `upi://pay?${params.toString()}`;
}

export function buildUpiQrImageUrl(upiUri: string): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(upiUri)}`;
}

export function extractGoogleSheetInfo(rawUrl: string): { sheetId: string; gid?: string } | null {
  const trimmed = rawUrl.trim();
  const idMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!idMatch) return null;
  const gidMatch = trimmed.match(/[?#&]gid=(\d+)/);
  return { sheetId: idMatch[1], gid: gidMatch?.[1] };
}

export async function fetchGoogleSheetCsv(rawUrl: string): Promise<string> {
  const info = extractGoogleSheetInfo(rawUrl);
  if (!info) {
    throw new Error('Paste a valid Google Sheets link (docs.google.com/spreadsheets/d/...)');
  }
  const gidPart = info.gid ? `&gid=${info.gid}` : '';
  const gvizUrl = `https://docs.google.com/spreadsheets/d/${info.sheetId}/gviz/tq?tqx=out:csv${gidPart}`;

  const resp = await fetch(gvizUrl, { method: 'GET', mode: 'cors' });
  if (!resp.ok) {
    throw new Error('Could not read sheet — make sure Share is set to "Anyone with the link → Viewer".');
  }
  const text = await resp.text();
  if (!text.trim() || text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
    throw new Error('Sheet is private! In Google Sheets tap Share → "Anyone with the link" → Viewer, then retry.');
  }
  return text;
}
