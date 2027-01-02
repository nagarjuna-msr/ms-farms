import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AIDraft,
  Animal,
  AnimalSchedule,
  AuditEntry,
  Customer,
  Expense,
  ExpenseCategory,
  ExpenseShed,
  FarmData,
  FarmSettings,
  IncomeCategory,
  IncomeEntry,
  Medicine,
  Payment,
  SavedSessionSheet,
  SessionType,
  ShedFilter,
  ShedId
} from '../types';
import {
  CURRENT_SCHEMA_VERSION,
  addDaysISO,
  buildSeedMedicines,
  createCleanEmptyFarmData,
  createSeedFarmData,
  migrateFarmData,
  todayISO
} from '../data/seed';
import {
  addMonthsISO,
  getCustomerRate,
  getEffectiveDelivery,
  getScheduleIntervalMonths,
  getSessionMilkYield,
  getSessionStats,
  isCalfOn,
  overrideKey,
  syncAnimalEarliestVaccine
} from '../utils/farmMath';
import { mergeCustomersBatch, type CustomerImportMode } from '../utils/sheetParser';
import {
  initFirebaseIfConfigured,
  pullFarmFromCloud,
  pushFarmToCloud,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuth
} from '../services/firebaseSync';

const STORAGE_KEY = 'ms_farms_pwa_v1';
const BACKUP_V1_KEY = 'ms_farms_backup_v1';

function loadInitialData(): FarmData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FarmData>;
      if (parsed && parsed.settings && Array.isArray(parsed.customers)) {
        if ((parsed.schemaVersion ?? 1) < CURRENT_SCHEMA_VERSION) {
          try {
            if (!localStorage.getItem(BACKUP_V1_KEY)) {
              localStorage.setItem(BACKUP_V1_KEY, raw);
            }
          } catch {
            // ignore quota
          }
        }
        return migrateFarmData(parsed);
      }
    }
  } catch (e) {
    console.warn('Failed to parse local farm store:', e);
  }
  return createSeedFarmData();
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export function useFarmStore() {
  const [data, setData] = useState<FarmData>(loadInitialData);
  const [activeDate, setActiveDate] = useState<string>(todayISO());
  const [activeSession, setActiveSession] = useState<SessionType>(() =>
    new Date().getHours() >= 14 ? 'evening' : 'morning'
  );
  const [shedFilter, setShedFilter] = useState<ShedFilter>('all');
  const [toast, setToast] = useState<{ message: string; auditId?: string; undoFn?: () => void } | null>(null);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [firebaseReady, setFirebaseReady] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'offline'>('local');
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string, auditId?: string, undoFn?: () => void) => {
    setToast({ message, auditId, undoFn });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5500);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('LocalStorage quota warning:', e);
    }

    if (cloudUser && firebaseReady) {
      setSyncStatus('syncing');
      const t = window.setTimeout(() => {
        pushFarmToCloud(cloudUser.uid, data)
          .then(() => setSyncStatus('synced'))
          .catch(() => setSyncStatus('offline'));
      }, 900);
      return () => window.clearTimeout(t);
    }
  }, [data, cloudUser, firebaseReady]);

  useEffect(() => {
    const res = initFirebaseIfConfigured(data.settings.firebaseConfigJson);
    setFirebaseReady(res.ready);
    if (!res.ready) return;
    const unsub = subscribeAuth(async (u) => {
      setCloudUser(u);
      if (u) {
        setSyncStatus('syncing');
        const remote = await pullFarmFromCloud(u.uid).catch(() => null);
        if (remote && remote.lastUpdatedAt && remote.lastUpdatedAt > data.lastUpdatedAt) {
          setData(migrateFarmData(remote));
        }
        setSyncStatus('synced');
      } else {
        setSyncStatus('local');
      }
    });
    return unsub;
  }, [data.settings.firebaseConfigJson]);

  const mutateWithAudit = useCallback(
    (
      updater: (prev: FarmData) => { next: FarmData; entry: Omit<AuditEntry, 'id' | 'timestamp' | 'timeLabel' | 'undone'> },
      toastText?: string
    ) => {
      const id = `aud-${Date.now()}-${Math.floor(Math.random() * 999)}`;
      setData((prev) => {
        const { next, entry } = updater(prev);
        const fullEntry: AuditEntry = {
          ...entry,
          id,
          timestamp: new Date().toISOString(),
          timeLabel: nowTimeLabel(),
          undone: false
        };
        return {
          ...next,
          audit: [fullEntry, ...next.audit].slice(0, 120),
          lastUpdatedAt: new Date().toISOString()
        };
      });
      if (toastText) showToast(toastText, id);
      return id;
    },
    [showToast]
  );

  // ==================== DELIVERY MUTATIONS ====================
  const adjustDeliveryQty = useCallback(
    (customerId: string, delta: number, date = activeDate, session = activeSession) => {
      let toastLabel = '';
      mutateWithAudit(
        (prev) => {
          const cust = prev.customers.find((c) => c.id === customerId);
          if (!cust) {
            return {
              next: prev,
              entry: {
                source: 'manual',
                engineUsed: 'Manual Tap',
                shedContext: 'all',
                utterance: 'No-op',
                summary: 'Customer not found',
                diff: ''
              }
            };
          }
          const key = overrideKey(date, session, customerId);
          const reg = session === 'morning' ? cust.morningRegular : cust.eveningRegular;
          const prevOv = prev.deliveryOverrides[key];
          const prevQty = prevOv ? (prevOv.off ? 0 : prevOv.qty) : reg;
          const nextQty = Math.max(0, +(prevQty + delta).toFixed(1));
          const nextOff = nextQty === 0;
          toastLabel = `${cust.name}: ${nextOff ? 'Marked OFF' : `${nextQty.toFixed(1)} L`}`;

          const nextOverrides = { ...prev.deliveryOverrides };
          if (!nextOff && nextQty === reg) delete nextOverrides[key];
          else nextOverrides[key] = { off: nextOff, qty: nextQty };

          return {
            next: { ...prev, deliveryOverrides: nextOverrides },
            entry: {
              source: 'manual',
              engineUsed: 'Manual Tap',
              shedContext: 'all',
              utterance: `Adjusted ${cust.name} (${session})`,
              summary: toastLabel,
              diff: `${prevQty.toFixed(1)} L → ${nextOff ? 'OFF' : `${nextQty.toFixed(1)} L`}`,
              snapshot: { deliveryOverrides: { [key]: prevOv } }
            }
          };
        },
        undefined
      );
      if (toastLabel) showToast(toastLabel);
    },
    [activeDate, activeSession, mutateWithAudit, showToast]
  );

  const toggleDeliveryOff = useCallback(
    (customerId: string, date = activeDate, session = activeSession) => {
      let toastLabel = '';
      mutateWithAudit(
        (prev) => {
          const cust = prev.customers.find((c) => c.id === customerId);
          if (!cust) {
            return {
              next: prev,
              entry: {
                source: 'manual',
                engineUsed: 'Manual Tap',
                shedContext: 'all',
                utterance: 'No-op',
                summary: 'Customer not found',
                diff: ''
              }
            };
          }
          const key = overrideKey(date, session, customerId);
          const reg = session === 'morning' ? cust.morningRegular : cust.eveningRegular;
          const prevOv = prev.deliveryOverrides[key];
          const currentlyOff = prevOv?.off ?? false;
          const prevQty = prevOv ? (prevOv.off ? 0 : prevOv.qty) : reg;
          toastLabel = `${cust.name} ${currentlyOff ? 'restored' : 'marked OFF'}`;

          const nextOverrides = { ...prev.deliveryOverrides };
          if (currentlyOff) delete nextOverrides[key];
          else nextOverrides[key] = { off: true, qty: 0 };
          return {
            next: { ...prev, deliveryOverrides: nextOverrides },
            entry: {
              source: 'manual',
              engineUsed: 'Manual Tap',
              shedContext: 'all',
              utterance: `${currentlyOff ? 'Restored' : 'Marked Off'} ${cust.name} (${session})`,
              summary: `${cust.name} ${currentlyOff ? `restored (${reg} L)` : 'marked OFF'}`,
              diff: currentlyOff ? `OFF → ${reg} L` : `${prevQty} L → OFF`,
              snapshot: { deliveryOverrides: { [key]: prevOv } }
            }
          };
        },
        undefined
      );
      if (toastLabel) showToast(toastLabel);
    },
    [activeDate, activeSession, mutateWithAudit, showToast]
  );

  const restoreDeliveryRegular = useCallback(
    (customerId: string, date = activeDate, session = activeSession) => {
      const cust = data.customers.find((c) => c.id === customerId);
      if (!cust) return;
      const key = overrideKey(date, session, customerId);
      const prevOv = data.deliveryOverrides[key];
      if (!prevOv) return;
      const reg = session === 'morning' ? cust.morningRegular : cust.eveningRegular;

      mutateWithAudit(
        (prev) => {
          const nextOverrides = { ...prev.deliveryOverrides };
          delete nextOverrides[key];
          return {
            next: { ...prev, deliveryOverrides: nextOverrides },
            entry: {
              source: 'manual',
              engineUsed: 'Manual Tap',
              shedContext: 'all',
              utterance: `Restored regular quantity for ${cust.name}`,
              summary: `${cust.name} restored to ${reg} L`,
              diff: `${prevOv.off ? 'OFF' : `${prevOv.qty} L`} → ${reg} L`,
              snapshot: { deliveryOverrides: { [key]: prevOv } }
            }
          };
        },
        `${cust.name} restored to ${reg} L`
      );
    },
    [activeDate, activeSession, data.customers, data.deliveryOverrides, mutateWithAudit]
  );

  // ==================== MILK YIELD & SESSION CLOSE ====================
  const setMilkYield = useCallback(
    (buffaloL: number, cowL: number, date = activeDate, session = activeSession) => {
      const prevDay = data.dailyYields[date];
      const curM = getSessionMilkYield(data, date, 'morning');
      const curE = getSessionMilkYield(data, date, 'evening');
      const cleanBuff = Math.max(0, +buffaloL.toFixed(1));
      const cleanCow = Math.max(0, +cowL.toFixed(1));
      const total = +(cleanBuff + cleanCow).toFixed(1);

      mutateWithAudit(
        (prev) => {
          const baseS1 = prevDay?.shed1 ?? { morning: 35.5, evening: 25.0 };
          const baseS2 = prevDay?.shed2 ?? { morning: 26.0, evening: 19.0 };
          const buffObj = {
            morning: session === 'morning' ? cleanBuff : curM.buffalo,
            evening: session === 'evening' ? cleanBuff : curE.buffalo
          };
          const cowObj = {
            morning: session === 'morning' ? cleanCow : curM.cow,
            evening: session === 'evening' ? cleanCow : curE.cow
          };

          return {
            next: {
              ...prev,
              dailyYields: {
                ...prev.dailyYields,
                [date]: {
                  shed1: { ...baseS1, [session]: cleanBuff },
                  shed2: { ...baseS2, [session]: cleanCow },
                  buffalo: buffObj,
                  cow: cowObj
                }
              }
            },
            entry: {
              source: 'manual',
              engineUsed: 'Yield Log',
              shedContext: 'all',
              utterance: `Updated ${session} milk yield (${date})`,
              summary: `${session === 'morning' ? 'Morning' : 'Evening'} yield: ${total} L`,
              diff: `Buffalo ${cleanBuff} L · Cow ${cleanCow} L`,
              snapshot: { dailyYields: { [date]: prevDay } }
            }
          };
        },
        `Yield saved: ${total} L (${cleanBuff}L Buff · ${cleanCow}L Cow)`
      );
    },
    [activeDate, activeSession, data, mutateWithAudit]
  );

  const setShedYield = useCallback(
    (_shedId: ShedId, liters: number, date = activeDate, session = activeSession) => {
      const cur = getSessionMilkYield(data, date, session);
      setMilkYield(liters, cur.cow, date, session);
    },
    [activeDate, activeSession, data, setMilkYield]
  );

  const closeAndAdvanceSession = useCallback(
    (date = activeDate, session = activeSession) => {
      const sheetId = `sheet-${date}-${session}-${Date.now()}`;

      mutateWithAudit(
        (prev) => {
          const prevClosed = prev.closedSessions[date] ?? { morning: false, evening: false };
          const stats = getSessionStats(prev, date, session, 'all');
          const yld = getSessionMilkYield(prev, date, session);
          const rows = prev.customers
            .filter((c) => c.active)
            .map((c) => {
              const eff = getEffectiveDelivery(prev, date, session, c);
              const rate = getCustomerRate(c, prev);
              return {
                customerId: c.id,
                name: c.name,
                phone: c.phone,
                milkType: c.milkType,
                qty: eff.qty,
                off: eff.off,
                amount: Math.round(eff.qty * rate)
              };
            });

          const newSheet: SavedSessionSheet = {
            id: sheetId,
            date,
            session,
            closedAt: `${date}, ${nowTimeLabel()}`,
            yieldBuff: yld.buffalo,
            yieldCow: yld.cow,
            deliveredBuff: stats.buffaloL,
            deliveredCow: stats.cowL,
            salesAmount: stats.revenue,
            offCount: stats.offCount,
            rows
          };

          // Upsert by (date, session) so re-closing a date+session never duplicates revenue
          const existingSame = (prev.savedSheets || []).filter((s) => s.date === date && s.session === session);
          const others = (prev.savedSheets || []).filter((s) => !(s.date === date && s.session === session));

          return {
            next: {
              ...prev,
              closedSessions: {
                ...prev.closedSessions,
                [date]: { ...prevClosed, [session]: true }
              },
              savedSheets: [newSheet, ...others].slice(0, 120)
            },
            entry: {
              source: 'manual',
              engineUsed: 'Session Close',
              shedContext: 'all',
              utterance: `Closed ${session} session (${date})`,
              summary: `Saved ${session === 'morning' ? 'Morning' : 'Evening'} sheet (${stats.delivered} L · ₹${stats.revenue.toLocaleString('en-IN')})`,
              diff: `${stats.delivered} L delivered · Moved to next session`,
              snapshot: {
                closedSessions: { [date]: { [session]: prevClosed[session] } },
                savedSheetsAddedIds: [sheetId],
                savedSheetsRemoved: existingSame.length ? existingSame : undefined
              }
            }
          };
        },
        session === 'morning'
          ? `Morning sheet saved! Moved to Evening.`
          : `Evening sheet saved! Moved to tomorrow Morning.`
      );

      if (session === 'morning') {
        setActiveSession('evening');
      } else {
        setActiveSession('morning');
        setActiveDate(addDaysISO(date, 1));
      }
    },
    [activeDate, activeSession, mutateWithAudit]
  );

  const deleteSavedSheet = useCallback(
    (sheetId: string, jumpToSession = false) => {
      const target = (data.savedSheets || []).find((s) => s.id === sheetId);
      if (!target) return;

      mutateWithAudit(
        (prev) => {
          const remaining = (prev.savedSheets || []).filter((s) => s.id !== sheetId);
          const stillHasSameSlot = remaining.some((s) => s.date === target.date && s.session === target.session);
          const prevDayClosed = prev.closedSessions[target.date] ?? { morning: false, evening: false };
          const nextClosed = stillHasSameSlot
            ? prev.closedSessions
            : {
                ...prev.closedSessions,
                [target.date]: { ...prevDayClosed, [target.session]: false }
              };

          return {
            next: {
              ...prev,
              savedSheets: remaining,
              closedSessions: nextClosed
            },
            entry: {
              source: 'manual',
              engineUsed: 'Sheets',
              shedContext: 'all',
              utterance: `Deleted ${target.session} sheet (${target.date})`,
              summary: `Deleted ${target.session === 'morning' ? 'Morning' : 'Evening'} sheet (${target.date})`,
              diff: stillHasSameSlot ? 'Removed duplicate sheet' : 'Sheet deleted & session unlocked for re-edit',
              snapshot: {
                savedSheetsRemoved: [target],
                closedSessions: stillHasSameSlot
                  ? undefined
                  : { [target.date]: { [target.session]: prevDayClosed[target.session] } }
              }
            }
          };
        },
        jumpToSession
          ? `Deleted sheet & opened ${target.date} (${target.session}) for editing`
          : `Deleted ${target.session === 'morning' ? 'Morning' : 'Evening'} sheet — session unlocked`
      );

      if (jumpToSession) {
        setActiveDate(target.date);
        setActiveSession(target.session);
      }
    },
    [data.savedSheets, mutateWithAudit]
  );

  const toggleCloseSession = useCallback(
    (close: boolean, date = activeDate, session = activeSession) => {
      if (close) {
        closeAndAdvanceSession(date, session);
        return;
      }
      const prevClosed = data.closedSessions[date] ?? { morning: false, evening: false };
      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            closedSessions: {
              ...prev.closedSessions,
              [date]: { ...prevClosed, [session]: false }
            }
          },
          entry: {
            source: 'manual',
            engineUsed: 'Manual Tap',
            shedContext: 'all',
            utterance: `Reopened ${session} session (${date})`,
            summary: `${session === 'morning' ? 'Morning' : 'Evening'} session reopened`,
            diff: 'Closed → Open',
            snapshot: { closedSessions: { [date]: { [session]: prevClosed[session] } } }
          }
        }),
        `${session === 'morning' ? 'Morning' : 'Evening'} session reopened`
      );
    },
    [activeDate, activeSession, closeAndAdvanceSession, data.closedSessions, mutateWithAudit]
  );

  // ==================== CUSTOMER CRUD & SHEET IMPORT ====================
  const addCustomer = useCallback(
    (cust: Omit<Customer, 'id' | 'active'>): Customer => {
      const newCustomer: Customer = {
        ...cust,
        id: `cust-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        active: true
      };
      setData((prev) => ({
        ...prev,
        customers: [newCustomer, ...prev.customers],
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast(`Added customer: ${newCustomer.name}`);
      return newCustomer;
    },
    [showToast]
  );

  const updateCustomer = useCallback(
    (id: string, patch: Partial<Customer>) => {
      setData((prev) => ({
        ...prev,
        customers: prev.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast('Customer updated ✓');
    },
    [showToast]
  );

  const deleteCustomer = useCallback(
    (id: string) => {
      const target = data.customers.find((c) => c.id === id);
      if (!target) return;

      mutateWithAudit(
        (prev) => {
          const found = prev.customers.find((c) => c.id === id);
          if (!found) {
            return {
              next: prev,
              entry: {
                source: 'manual',
                engineUsed: 'Deliveries',
                shedContext: 'all',
                utterance: 'Delete customer',
                summary: 'Customer already removed',
                diff: ''
              }
            };
          }
          const removedOverrides: Record<string, (typeof prev.deliveryOverrides)[string]> = {};
          const nextOverrides = { ...prev.deliveryOverrides };
          for (const [k, v] of Object.entries(nextOverrides)) {
            const parts = k.split('_');
            if (parts.slice(2).join('_') === id) {
              removedOverrides[k] = v;
              delete nextOverrides[k];
            }
          }
          return {
            next: {
              ...prev,
              customers: prev.customers.filter((c) => c.id !== id),
              deliveryOverrides: nextOverrides
            },
            entry: {
              source: 'manual',
              engineUsed: 'Deliveries',
              shedContext: 'all',
              utterance: `Deleted customer ${found.name}`,
              summary: `Deleted customer: ${found.name}`,
              diff: `Removed from route`,
              snapshot: {
                customersRemoved: [found],
                deliveryOverrides: Object.keys(removedOverrides).length ? removedOverrides : undefined
              }
            }
          };
        },
        `Deleted customer: ${target.name}`
      );
    },
    [data.customers, mutateWithAudit]
  );

  const upsertCustomersBatch = useCallback(
    (items: Array<Omit<Customer, 'id' | 'active'>>, mode: CustomerImportMode) => {
      if (items.length === 0) return;
      const batchTs = Date.now();
      const preview = mergeCustomersBatch(data.customers, items, mode, batchTs);

      setData((prev) => {
        const merged = mergeCustomersBatch(prev.customers, items, mode, batchTs);
        return {
          ...prev,
          customers: merged.nextCustomers,
          settings: {
            ...prev.settings,
            googleSheetLastSync: `${todayISO()}, ${nowTimeLabel()}`
          },
          lastUpdatedAt: new Date().toISOString()
        };
      });

      if (mode === 'replace') {
        showToast(`Replaced list with ${preview.added} customers ✓`);
      } else {
        const parts: string[] = [];
        if (preview.added > 0) parts.push(`${preview.added} added`);
        if (preview.updated > 0) parts.push(`${preview.updated} updated`);
        showToast(`Customers synced: ${parts.join(', ') || `${items.length} processed`} ✓`);
      }
    },
    [data.customers, showToast]
  );

  // ==================== MEDICINE KIT CRUD & SHEET IMPORT ====================
  const addMedicine = useCallback(
    (med: Omit<Medicine, 'id' | 'updatedAt'>): Medicine => {
      const created: Medicine = {
        ...med,
        id: `med-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        updatedAt: new Date().toISOString()
      };
      setData((prev) => ({
        ...prev,
        medicines: [created, ...prev.medicines],
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast(`Added medicine: ${created.name}`);
      return created;
    },
    [showToast]
  );

  const updateMedicine = useCallback(
    (id: string, patch: Partial<Medicine>) => {
      setData((prev) => ({
        ...prev,
        medicines: prev.medicines.map((m) =>
          m.id === id ? { ...m, ...patch, updatedAt: new Date().toISOString() } : m
        ),
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast('Medicine updated ✓');
    },
    [showToast]
  );

  const deleteMedicine = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        medicines: prev.medicines.filter((m) => m.id !== id),
        herd: prev.herd.map((a) => ({
          ...a,
          schedules: (a.schedules || []).map((s) =>
            s.medicineId === id ? { ...s, medicineId: undefined } : s
          )
        })),
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast('Medicine removed');
    },
    [showToast]
  );

  const upsertMedicinesBatch = useCallback(
    (items: Array<Omit<Medicine, 'id' | 'updatedAt'>>, mode: 'add' | 'update') => {
      if (items.length === 0) return;
      let added = 0;
      let updated = 0;
      for (const item of items) {
        const exists =
          mode === 'update' &&
          data.medicines.some((m) => m.name.toLowerCase() === item.name.toLowerCase());
        if (exists) updated++;
        else added++;
      }

      const now = new Date().toISOString();
      const batchTs = Date.now();
      setData((prev) => {
        const nextList = [...prev.medicines];
        items.forEach((item, idx) => {
          const matchIdx =
            mode === 'update'
              ? nextList.findIndex((m) => m.name.toLowerCase() === item.name.toLowerCase())
              : -1;
          if (matchIdx >= 0) {
            nextList[matchIdx] = { ...nextList[matchIdx], ...item, updatedAt: now };
          } else {
            nextList.unshift({
              ...item,
              id: `med-imp-${batchTs}-${idx}-${Math.floor(Math.random() * 999)}`,
              updatedAt: now
            });
          }
        });
        return {
          ...prev,
          medicines: nextList,
          settings: {
            ...prev.settings,
            googleSheetLastSync: `${todayISO()}, ${nowTimeLabel()}`
          },
          lastUpdatedAt: now
        };
      });
      showToast(`Medicines synced: ${added} added${updated ? `, ${updated} updated` : ''} ✓`);
    },
    [data.medicines, showToast]
  );

  // ==================== HERD, EASY RESCHEDULE & BATCH SCHEDULES ====================
  const logBatchSchedule = useCallback(
    (params: {
      animalIds: string[];
      protocol: string;
      doneDate: string;
      adultIntervalMonths: number;
      calfIntervalMonths: number;
      medicineId?: string;
      reminderEnabled?: boolean;
      notes?: string;
    }) => {
      if (params.animalIds.length === 0) return;
      const targets = data.herd.filter((a) => params.animalIds.includes(a.id));
      if (targets.length === 0) return;

      const prevSnapshots = targets.map((a) => ({
        ...a,
        vaccinations: [...a.vaccinations],
        schedules: (a.schedules || []).map((s) => ({ ...s, history: [...s.history] }))
      }));

      const med = params.medicineId
        ? data.medicines.find((m) => m.id === params.medicineId)
        : undefined;

      mutateWithAudit(
        (prev) => {
          const idSet = new Set(params.animalIds);
          const nextHerd = prev.herd.map((animal) => {
            if (!idSet.has(animal.id)) return animal;

            const calf = isCalfOn(animal, params.doneDate);
            const interval = getScheduleIntervalMonths(
              {
                adultIntervalMonths: params.adultIntervalMonths,
                calfIntervalMonths: params.calfIntervalMonths
              },
              animal,
              params.doneDate
            );
            const nextDueDate = addMonthsISO(params.doneDate, interval);
            const doseGiven = med ? (calf ? med.calfDose : med.adultDose) : undefined;

            const existingIdx = (animal.schedules || []).findIndex(
              (s) => s.protocol.toLowerCase() === params.protocol.toLowerCase()
            );
            const nextSchedules = [...(animal.schedules || [])];
            const historyItem = { date: params.doneDate, doseGiven, notes: params.notes };

            if (existingIdx >= 0) {
              const cur = nextSchedules[existingIdx];
              nextSchedules[existingIdx] = {
                ...cur,
                lastDoneDate: params.doneDate,
                nextDueDate,
                adultIntervalMonths: params.adultIntervalMonths,
                calfIntervalMonths: params.calfIntervalMonths,
                medicineId: params.medicineId ?? cur.medicineId,
                reminderEnabled: params.reminderEnabled ?? cur.reminderEnabled ?? true,
                history: [historyItem, ...cur.history]
              };
            } else {
              nextSchedules.push({
                id: `sch-${Date.now()}-${Math.floor(Math.random() * 999)}`,
                protocol: params.protocol,
                lastDoneDate: params.doneDate,
                nextDueDate,
                adultIntervalMonths: params.adultIntervalMonths,
                calfIntervalMonths: params.calfIntervalMonths,
                medicineId: params.medicineId,
                reminderEnabled: params.reminderEnabled ?? true,
                history: [historyItem]
              });
            }

            return syncAnimalEarliestVaccine({
              ...animal,
              schedules: nextSchedules,
              vaccinations: [
                {
                  id: `vac-${Date.now()}-${Math.floor(Math.random() * 999)}`,
                  name: params.protocol,
                  date: params.doneDate,
                  notes: doseGiven ? `${med?.name} (${doseGiven})` : params.notes
                },
                ...animal.vaccinations
              ]
            });
          });

          return {
            next: { ...prev, herd: nextHerd },
            entry: {
              source: 'manual',
              engineUsed: 'Schedule Log',
              shedContext: 'all',
              utterance: `Logged ${params.protocol} for ${targets.length} cattle on ${params.doneDate}`,
              summary: `${params.protocol} logged (${targets.length} cattle)`,
              diff: `Adult +${params.adultIntervalMonths}m · Calf +${params.calfIntervalMonths}m`,
              snapshot: { animalPrev: prevSnapshots }
            }
          };
        },
        `${params.protocol} saved for ${targets.length} cattle ✓`
      );
    },
    [data.herd, data.medicines, mutateWithAudit]
  );

  const rescheduleAnimalProtocol = useCallback(
    (params: {
      animalId: string;
      protocol: string;
      nextDueDate: string;
      intervalMonths: number;
      medicineId?: string;
      reminderEnabled?: boolean;
    }) => {
      const target = data.herd.find((a) => a.id === params.animalId);
      if (!target) return;
      const prevSnap: Animal = {
        ...target,
        vaccinations: [...target.vaccinations],
        schedules: (target.schedules || []).map((s) => ({ ...s, history: [...s.history] }))
      };
      const calf = isCalfOn(target);

      mutateWithAudit(
        (prev) => {
          const nextHerd = prev.herd.map((animal) => {
            if (animal.id !== params.animalId) return animal;
            const nextSchedules = [...(animal.schedules || [])];
            const idx = nextSchedules.findIndex(
              (s) => s.protocol.toLowerCase() === params.protocol.toLowerCase()
            );
            if (idx >= 0) {
              const cur = nextSchedules[idx];
              nextSchedules[idx] = {
                ...cur,
                nextDueDate: params.nextDueDate,
                adultIntervalMonths: calf ? cur.adultIntervalMonths : params.intervalMonths,
                calfIntervalMonths: calf ? params.intervalMonths : cur.calfIntervalMonths,
                medicineId: params.medicineId || undefined,
                reminderEnabled: params.reminderEnabled ?? cur.reminderEnabled ?? true
              };
            } else {
              nextSchedules.push({
                id: `sch-${Date.now()}`,
                protocol: params.protocol,
                nextDueDate: params.nextDueDate,
                adultIntervalMonths: calf ? 3 : params.intervalMonths,
                calfIntervalMonths: calf ? params.intervalMonths : 1,
                medicineId: params.medicineId || undefined,
                reminderEnabled: params.reminderEnabled ?? true,
                history: []
              });
            }
            return syncAnimalEarliestVaccine({ ...animal, schedules: nextSchedules });
          });

          return {
            next: { ...prev, herd: nextHerd },
            entry: {
              source: 'manual',
              engineUsed: 'Reschedule',
              shedContext: 'all',
              utterance: `Rescheduled ${params.protocol} for ${target.tag} (${target.name})`,
              summary: `${target.tag} ${params.protocol} → ${params.nextDueDate}`,
              diff: `Every ${params.intervalMonths}m`,
              snapshot: { animalPrev: [prevSnap] }
            }
          };
        },
        `Reminder updated for ${target.name} ✓`
      );
    },
    [data.herd, mutateWithAudit]
  );

  const logVaccine = useCallback(
    (animalId: string, protocolName?: string) => {
      const animal = data.herd.find((a) => a.id === animalId);
      if (!animal) return;
      const proto = protocolName || animal.nextVaccineName || 'Deworming';
      const existing = (animal.schedules || []).find(
        (s) => s.protocol.toLowerCase() === proto.toLowerCase()
      );
      const isDeworm = /deworm/i.test(proto);
      logBatchSchedule({
        animalIds: [animalId],
        protocol: proto,
        doneDate: activeDate,
        adultIntervalMonths: existing?.adultIntervalMonths ?? (isDeworm ? 3 : 6),
        calfIntervalMonths: existing?.calfIntervalMonths ?? (isDeworm ? 1 : 6),
        medicineId:
          existing?.medicineId ??
          (isDeworm
            ? animal.breeding && animal.breeding.pdStatus !== 'delivered'
              ? 'med-fentas'
              : 'med-deworm'
            : undefined)
      });
    },
    [activeDate, data.herd, logBatchSchedule]
  );

  const addAnimal = useCallback(
    (
      animal: Omit<Animal, 'id' | 'sparkline' | 'vaccinations' | 'schedules'> & {
        schedules?: AnimalSchedule[];
      }
    ): Animal => {
      const isCalf = animal.type === 'Calf';
      const defaultSchedules: AnimalSchedule[] =
        animal.schedules && animal.schedules.length > 0
          ? animal.schedules
          : [
              {
                id: `sch-new-${Date.now()}`,
                protocol: animal.nextVaccineName || 'Deworming',
                nextDueDate: animal.nextVaccineDue || addMonthsISO(todayISO(), isCalf ? 1 : 3),
                adultIntervalMonths: /deworm/i.test(animal.nextVaccineName || '') ? 3 : 6,
                calfIntervalMonths: /deworm/i.test(animal.nextVaccineName || '') ? 1 : 6,
                medicineId: /deworm/i.test(animal.nextVaccineName || '')
                  ? isCalf
                    ? 'med-fentas'
                    : 'med-deworm'
                  : undefined,
                history: []
              }
            ];

      const newAnimal: Animal = syncAnimalEarliestVaccine({
        ...animal,
        id: `animal-${Date.now()}`,
        sparkline: Array(7).fill(animal.dailyYieldL),
        vaccinations: [],
        schedules: defaultSchedules
      });

      setData((prev) => ({
        ...prev,
        herd: [newAnimal, ...prev.herd],
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast(`Added ${newAnimal.tag} (${newAnimal.name}) ✓`);
      return newAnimal;
    },
    [showToast]
  );

  const updateAnimal = useCallback(
    (id: string, patch: Partial<Animal>) => {
      const target = data.herd.find((a) => a.id === id);
      if (!target) return;
      const prevSnap: Animal = {
        ...target,
        vaccinations: [...target.vaccinations],
        schedules: (target.schedules || []).map((s) => ({ ...s, history: [...s.history] })),
        breeding: target.breeding ? { ...target.breeding } : undefined
      };
      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            herd: prev.herd.map((a) => (a.id === id ? syncAnimalEarliestVaccine({ ...a, ...patch }) : a))
          },
          entry: {
            source: 'manual',
            engineUsed: 'Herd',
            shedContext: 'all',
            utterance: `Updated ${target.tag} (${target.name})`,
            summary: `Updated ${patch.tag || target.tag} (${patch.name || target.name})`,
            diff: 'Animal profile updated',
            snapshot: { animalPrev: [prevSnap] }
          }
        }),
        `Updated ${patch.name || target.name} ✓`
      );
    },
    [data.herd, mutateWithAudit]
  );

  const deleteAnimal = useCallback(
    (id: string) => {
      const target = data.herd.find((a) => a.id === id);
      if (!target) return;
      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            herd: prev.herd.filter((a) => a.id !== id)
          },
          entry: {
            source: 'manual',
            engineUsed: 'Herd',
            shedContext: 'all',
            utterance: `Removed ${target.tag} (${target.name})`,
            summary: `Removed ${target.tag} (${target.name})`,
            diff: 'Removed from herd',
            snapshot: { animalsRemoved: [target] }
          }
        }),
        `Removed ${target.name}`
      );
    },
    [data.herd, mutateWithAudit]
  );

  const updateAnimalBreeding = useCallback(
    (
      animalId: string,
      breeding: Animal['breeding'] | null,
      statusLabel?: string,
      opts?: { setZeroYield?: boolean }
    ) => {
      const target = data.herd.find((a) => a.id === animalId);
      if (!target) return;
      const prevSnap: Animal = {
        ...target,
        vaccinations: [...target.vaccinations],
        schedules: (target.schedules || []).map((s) => ({ ...s, history: [...s.history] })),
        breeding: target.breeding ? { ...target.breeding } : undefined
      };
      const nextCalvingStatus =
        breeding == null
          ? 'Open / Milking'
          : breeding.pdStatus === 'delivered'
            ? 'Freshly Calved'
            : breeding.pdStatus === 'near_calving'
              ? `Near Calving · ${breeding.expectedCalvingDate}`
              : breeding.dryOffDoneDate
                ? `Dry Period · Due ${breeding.expectedCalvingDate}`
                : breeding.pdStatus === 'pregnant'
                  ? `Pregnant · Due ${breeding.expectedCalvingDate}`
                  : `AI Done · PD Pending`;

      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            herd: prev.herd.map((a) => {
              if (a.id !== animalId) return a;
              const copy: Animal = {
                ...a,
                calvingStatus: nextCalvingStatus,
                dailyYieldL: opts?.setZeroYield ? 0 : a.dailyYieldL
              };
              if (breeding == null) delete copy.breeding;
              else copy.breeding = breeding;
              return copy;
            })
          },
          entry: {
            source: 'manual',
            engineUsed: 'Calving Watch',
            shedContext: 'all',
            utterance: statusLabel || `Updated AI / Breeding for ${target.name}`,
            summary: `${target.tag} (${target.name}): ${statusLabel || nextCalvingStatus}`,
            diff: nextCalvingStatus,
            snapshot: { animalPrev: [prevSnap] }
          }
        }),
        statusLabel || `${target.name}: ${nextCalvingStatus}`
      );
    },
    [data.herd, mutateWithAudit]
  );

  const moveAnimalShed = useCallback(
    (animalId: string, newShed: ShedId) => {
      setData((prev) => ({
        ...prev,
        herd: prev.herd.map((a) => (a.id === animalId ? { ...a, shedId: newShed } : a)),
        lastUpdatedAt: new Date().toISOString()
      }));
    },
    []
  );

  // ==================== EXPENSES, EXTRA INCOMES & BILLS ====================
  const addExpense = useCallback(
    (exp: { shedId?: ExpenseShed; category: ExpenseCategory; amount: number; note: string; date?: string }) => {
      const id = `exp-${Date.now()}-${Math.floor(Math.random() * 999)}`;
      const entry: Expense = {
        id,
        date: exp.date || activeDate,
        shedId: exp.shedId || 'shed1',
        category: exp.category,
        amount: Math.round(exp.amount),
        note: exp.note || exp.category
      };
      mutateWithAudit(
        (prev) => ({
          next: { ...prev, expenses: [entry, ...prev.expenses] },
          entry: {
            source: 'manual',
            engineUsed: 'Balance',
            shedContext: 'all',
            utterance: `Expense: ${exp.category}`,
            summary: `Expense ₹${entry.amount.toLocaleString('en-IN')} · ${exp.category}`,
            diff: `−₹${entry.amount.toLocaleString('en-IN')}`,
            snapshot: { expensesAddedIds: [id] }
          }
        }),
        `Expense ₹${entry.amount.toLocaleString('en-IN')} saved`
      );
    },
    [activeDate, mutateWithAudit]
  );

  const deleteExpense = useCallback(
    (id: string) => {
      const target = data.expenses.find((e) => e.id === id);
      if (!target) return;
      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            expenses: prev.expenses.filter((e) => e.id !== id)
          },
          entry: {
            source: 'manual',
            engineUsed: 'Balance',
            shedContext: 'all',
            utterance: `Deleted expense: ${target.category}`,
            summary: `Deleted expense ₹${target.amount.toLocaleString('en-IN')}`,
            diff: `Removed ${target.category}`,
            snapshot: { expensesRemoved: [target] }
          }
        }),
        `Deleted expense ₹${target.amount.toLocaleString('en-IN')}`
      );
    },
    [data.expenses, mutateWithAudit]
  );

  const addExtraIncome = useCallback(
    (inc: { category: IncomeCategory; amount: number; note: string; date?: string }) => {
      const id = `inc-${Date.now()}-${Math.floor(Math.random() * 999)}`;
      const entry: IncomeEntry = {
        id,
        date: inc.date || activeDate,
        category: inc.category,
        amount: Math.round(inc.amount),
        note: inc.note || inc.category
      };
      mutateWithAudit(
        (prev) => ({
          next: { ...prev, extraIncomes: [entry, ...(prev.extraIncomes || [])] },
          entry: {
            source: 'manual',
            engineUsed: 'Balance',
            shedContext: 'all',
            utterance: `Income: ${inc.category}`,
            summary: `Income ₹${entry.amount.toLocaleString('en-IN')} · ${inc.category}`,
            diff: `+₹${entry.amount.toLocaleString('en-IN')}`,
            snapshot: { incomesAddedIds: [id] }
          }
        }),
        `Income ₹${entry.amount.toLocaleString('en-IN')} saved`
      );
    },
    [activeDate, mutateWithAudit]
  );

  const deleteExtraIncome = useCallback(
    (id: string) => {
      const target = (data.extraIncomes || []).find((i) => i.id === id);
      if (!target) return;
      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            extraIncomes: (prev.extraIncomes || []).filter((i) => i.id !== id)
          },
          entry: {
            source: 'manual',
            engineUsed: 'Balance',
            shedContext: 'all',
            utterance: `Deleted income: ${target.category}`,
            summary: `Deleted income ₹${target.amount.toLocaleString('en-IN')}`,
            diff: `Removed ${target.category}`,
            snapshot: { incomesRemoved: [target] }
          }
        }),
        `Deleted income ₹${target.amount.toLocaleString('en-IN')}`
      );
    },
    [data.extraIncomes, mutateWithAudit]
  );

  const recordPayment = useCallback(
    (customerId: string, month: string, amount: number, method: 'Cash' | 'UPI' | 'Other' = 'UPI') => {
      const cust = data.customers.find((c) => c.id === customerId);
      if (!cust || amount <= 0) return;
      const id = `pay-${Date.now()}`;
      const payment: Payment = {
        id,
        customerId,
        month,
        amount: Math.round(amount),
        date: activeDate,
        method,
        note: `${method} payment`
      };
      mutateWithAudit(
        (prev) => ({
          next: { ...prev, payments: [payment, ...prev.payments] },
          entry: {
            source: 'manual',
            engineUsed: 'Bills',
            shedContext: 'all',
            utterance: `Payment from ${cust.name} (${method})`,
            summary: `Received ₹${payment.amount.toLocaleString('en-IN')} from ${cust.name}`,
            diff: `+₹${payment.amount.toLocaleString('en-IN')} (${method})`,
            snapshot: { paymentsAddedIds: [id] }
          }
        }),
        `Marked Paid: ${cust.name} (₹${payment.amount.toLocaleString('en-IN')})`
      );
    },
    [activeDate, data.customers, mutateWithAudit]
  );

  const clearMonthPayments = useCallback(
    (customerId: string, month: string) => {
      const cust = data.customers.find((c) => c.id === customerId);
      const removed = data.payments.filter((p) => p.customerId === customerId && p.month === month);
      if (removed.length === 0) return;
      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            payments: prev.payments.filter((p) => !(p.customerId === customerId && p.month === month))
          },
          entry: {
            source: 'manual',
            engineUsed: 'Bills',
            shedContext: 'all',
            utterance: `Marked unpaid: ${cust?.name || customerId}`,
            summary: `Marked unpaid: ${cust?.name || 'Customer'} (${month})`,
            diff: `Cleared ${removed.length} payment${removed.length > 1 ? 's' : ''}`,
            snapshot: { paymentsRemoved: removed }
          }
        }),
        `Marked unpaid: ${cust?.name || 'Customer'}`
      );
    },
    [data.customers, data.payments, mutateWithAudit]
  );

  const markBillSent = useCallback((customerId: string, month: string) => {
    const key = `${month}_${customerId}`;
    setData((prev) => ({
      ...prev,
      billSent: {
        ...(prev.billSent || {}),
        [key]: { sent: true, sentAt: nowTimeLabel() }
      },
      lastUpdatedAt: new Date().toISOString()
    }));
  }, []);

  // ==================== COMMIT AI DRAFT ====================
  const commitAIDraft = useCallback(
    (draft: AIDraft) => {
      const enabled = draft.actions.filter((a) => a.enabled);
      if (enabled.length === 0) return;

      mutateWithAudit(
        (prev) => {
          const nextOverrides = { ...prev.deliveryOverrides };
          const snapOverrides: Record<string, (typeof prev.deliveryOverrides)[string] | undefined> = {};
          const nextYields = { ...prev.dailyYields };
          const snapYields: Record<string, (typeof prev.dailyYields)[string] | undefined> = {};
          let nextHerd = [...prev.herd];
          const snapAnimals: Animal[] = [];
          const nextExpenses = [...prev.expenses];
          const addedExpIds: string[] = [];
          const diffs: string[] = [];

          for (const act of enabled) {
            const sess = act.session || activeSession;
            if (act.type === 'delivery_off' && act.customerId) {
              const c = prev.customers.find((x) => x.id === act.customerId);
              if (c) {
                const k = overrideKey(activeDate, sess, c.id);
                if (!(k in snapOverrides)) snapOverrides[k] = prev.deliveryOverrides[k];
                nextOverrides[k] = { off: true, qty: 0 };
                diffs.push(`${c.name} (${sess}): OFF`);
              }
            } else if ((act.type === 'delivery_delta' || act.type === 'delivery_set') && act.customerId) {
              const c = prev.customers.find((x) => x.id === act.customerId);
              if (c) {
                const k = overrideKey(activeDate, sess, c.id);
                if (!(k in snapOverrides)) snapOverrides[k] = prev.deliveryOverrides[k];
                const reg = sess === 'morning' ? c.morningRegular : c.eveningRegular;
                const cur = nextOverrides[k]?.off ? 0 : (nextOverrides[k]?.qty ?? reg);
                const target =
                  act.type === 'delivery_set'
                    ? Math.max(0, act.qty ?? reg)
                    : Math.max(0, +(cur + (act.delta ?? 0.5)).toFixed(1));
                nextOverrides[k] = { off: target === 0, qty: target };
                diffs.push(`${c.name}: ${cur}L → ${target}L`);
              }
            } else if (act.type === 'yield_set' && act.qty !== undefined) {
              if (!(activeDate in snapYields)) snapYields[activeDate] = prev.dailyYields[activeDate];
              const curYield = getSessionMilkYield(prev, activeDate, sess);
              const base = nextYields[activeDate] ?? {
                shed1: { morning: 35.5, evening: 25.0 },
                shed2: { morning: 26.0, evening: 19.0 },
                buffalo: { morning: 46.0, evening: 33.0 },
                cow: { morning: 15.5, evening: 11.0 }
              };
              const buffBase = base.buffalo ?? { morning: curYield.buffalo, evening: curYield.buffalo };
              const cowBase = base.cow ?? { morning: curYield.cow, evening: curYield.cow };
              const targetShed = act.shedId === 'shed2' ? 'shed2' : 'shed1';
              nextYields[activeDate] = {
                ...base,
                [targetShed]: { ...base[targetShed], [sess]: act.qty },
                buffalo: targetShed === 'shed1' ? { ...buffBase, [sess]: act.qty } : { ...buffBase },
                cow: targetShed === 'shed2' ? { ...cowBase, [sess]: act.qty } : { ...cowBase }
              };
              diffs.push(`Milk yield (${sess}) → ${act.qty} L`);
            } else if (act.type === 'vaccine_log' && act.animalId) {
              const a = nextHerd.find((x) => x.id === act.animalId);
              if (a) {
                snapAnimals.push({
                  ...a,
                  vaccinations: [...a.vaccinations],
                  schedules: (a.schedules || []).map((s) => ({ ...s, history: [...s.history] }))
                });
                const vName = act.vaccineName || a.nextVaccineName || 'Deworming';
                const isDeworm = /deworm/i.test(vName);
                const existing = (a.schedules || []).find(
                  (s) => s.protocol.toLowerCase() === vName.toLowerCase()
                );
                const adultM = existing?.adultIntervalMonths ?? (isDeworm ? 3 : 6);
                const calfM = existing?.calfIntervalMonths ?? (isDeworm ? 1 : 6);
                const interval = getScheduleIntervalMonths(
                  { adultIntervalMonths: adultM, calfIntervalMonths: calfM },
                  a,
                  activeDate
                );
                const nextDue = addMonthsISO(activeDate, interval);
                const nextSchedules = [...(a.schedules || [])];
                if (existing) {
                  const idx = nextSchedules.indexOf(existing);
                  nextSchedules[idx] = {
                    ...existing,
                    lastDoneDate: activeDate,
                    nextDueDate: nextDue,
                    history: [{ date: activeDate, notes: 'Logged via AI' }, ...existing.history]
                  };
                } else {
                  nextSchedules.push({
                    id: `sch-ai-${Date.now()}`,
                    protocol: vName,
                    lastDoneDate: activeDate,
                    nextDueDate: nextDue,
                    adultIntervalMonths: adultM,
                    calfIntervalMonths: calfM,
                    medicineId: isDeworm ? 'med-fentas' : undefined,
                    history: [{ date: activeDate, notes: 'Logged via AI' }]
                  });
                }

                nextHerd = nextHerd.map((x) =>
                  x.id === a.id
                    ? syncAnimalEarliestVaccine({
                        ...x,
                        schedules: nextSchedules,
                        vaccinations: [
                          { id: `vac-ai-${Date.now()}`, name: vName, date: activeDate, notes: 'Logged via AI' },
                          ...x.vaccinations
                        ]
                      })
                    : x
                );
                diffs.push(`${a.tag}: ${vName} Done (+${interval}m)`);
              }
            } else if (act.type === 'expense_add' && act.amount && act.amount > 0) {
              const expId = `exp-ai-${Date.now()}-${Math.floor(Math.random() * 999)}`;
              nextExpenses.unshift({
                id: expId,
                date: activeDate,
                shedId: act.shedId || 'shed1',
                category: act.category || 'Feed',
                amount: Math.round(act.amount),
                note: act.note || draft.utterance
              });
              addedExpIds.push(expId);
              diffs.push(`${act.category || 'Expense'}: −₹${Math.round(act.amount)}`);
            }
          }

          return {
            next: {
              ...prev,
              deliveryOverrides: nextOverrides,
              dailyYields: nextYields,
              herd: nextHerd,
              expenses: nextExpenses,
              apiCostToday: draft.engineLabel.includes('Decision-2')
                ? +(prev.apiCostToday + 0.01).toFixed(2)
                : draft.engineLabel.includes('Gemini') || draft.engineLabel.includes('Insights')
                  ? +(prev.apiCostToday + 0.04).toFixed(2)
                  : prev.apiCostToday
            },
            entry: {
              source: draft.source,
              engineUsed: draft.engineLabel,
              shedContext: 'all',
              utterance: draft.utterance,
              summary: `Saved ${enabled.length} AI update${enabled.length > 1 ? 's' : ''}`,
              diff: diffs.join(' · '),
              snapshot: {
                deliveryOverrides: Object.keys(snapOverrides).length ? snapOverrides : undefined,
                dailyYields: Object.keys(snapYields).length ? snapYields : undefined,
                animalPrev: snapAnimals.length ? snapAnimals : undefined,
                expensesAddedIds: addedExpIds.length ? addedExpIds : undefined
              }
            }
          };
        },
        `Saved ${enabled.length} AI update${enabled.length > 1 ? 's' : ''} ✓`
      );
    },
    [activeDate, activeSession, mutateWithAudit]
  );

  // ==================== PERSISTENT UNDO ====================
  const undoAudit = useCallback(
    (auditId: string) => {
      let revertedTitle = '';
      setData((prev) => {
        const entry = prev.audit.find((a) => a.id === auditId);
        if (!entry || entry.undone) return prev;
        revertedTitle = entry.summary;

        const snap = entry.snapshot;
        const nextOverrides = { ...prev.deliveryOverrides };
        if (snap?.deliveryOverrides) {
          for (const [k, v] of Object.entries(snap.deliveryOverrides)) {
            if (v === undefined) delete nextOverrides[k];
            else nextOverrides[k] = v;
          }
        }

        const nextYields = { ...prev.dailyYields };
        if (snap?.dailyYields) {
          for (const [k, v] of Object.entries(snap.dailyYields)) {
            if (v === undefined) delete nextYields[k];
            else nextYields[k] = v;
          }
        }

        const nextClosed = { ...prev.closedSessions };
        if (snap?.closedSessions) {
          for (const [d, val] of Object.entries(snap.closedSessions)) {
            const existingDay = nextClosed[d] ?? { morning: false, evening: false };
            nextClosed[d] = { ...existingDay, ...val };
          }
        }

        let nextHerd = prev.herd;
        if (snap?.animalPrev?.length) {
          const map = new Map(snap.animalPrev.map((a) => [a.id, a]));
          nextHerd = prev.herd.map((a) => map.get(a.id) ?? a);
        }
        if (snap?.animalsRemoved?.length) {
          const existingIds = new Set(nextHerd.map((a) => a.id));
          nextHerd = [...snap.animalsRemoved.filter((a) => !existingIds.has(a.id)), ...nextHerd];
        }

        let nextCustomers = prev.customers;
        if (snap?.customersRemoved?.length) {
          const existingIds = new Set(prev.customers.map((c) => c.id));
          const toRestore = snap.customersRemoved.filter((c) => !existingIds.has(c.id));
          nextCustomers = [...toRestore, ...prev.customers];
        }

        let nextExpenses = snap?.expensesAddedIds?.length
          ? prev.expenses.filter((e) => !snap.expensesAddedIds!.includes(e.id))
          : prev.expenses;
        if (snap?.expensesRemoved?.length) {
          const existingIds = new Set(nextExpenses.map((e) => e.id));
          nextExpenses = [...snap.expensesRemoved.filter((e) => !existingIds.has(e.id)), ...nextExpenses];
        }

        let nextIncomes = snap?.incomesAddedIds?.length
          ? (prev.extraIncomes || []).filter((i) => !snap.incomesAddedIds!.includes(i.id))
          : prev.extraIncomes || [];
        if (snap?.incomesRemoved?.length) {
          const existingIds = new Set(nextIncomes.map((i) => i.id));
          nextIncomes = [...snap.incomesRemoved.filter((i) => !existingIds.has(i.id)), ...nextIncomes];
        }

        let nextSheets = snap?.savedSheetsAddedIds?.length
          ? (prev.savedSheets || []).filter((s) => !snap.savedSheetsAddedIds!.includes(s.id))
          : prev.savedSheets || [];
        if (snap?.savedSheetsRemoved?.length) {
          const existingIds = new Set(nextSheets.map((s) => s.id));
          nextSheets = [...snap.savedSheetsRemoved.filter((s) => !existingIds.has(s.id)), ...nextSheets];
        }

        let nextPayments = snap?.paymentsAddedIds?.length
          ? prev.payments.filter((p) => !snap.paymentsAddedIds!.includes(p.id))
          : prev.payments;
        if (snap?.paymentsRemoved?.length) {
          const existingIds = new Set(nextPayments.map((p) => p.id));
          nextPayments = [...snap.paymentsRemoved.filter((p) => !existingIds.has(p.id)), ...nextPayments];
        }

        return {
          ...prev,
          customers: nextCustomers,
          deliveryOverrides: nextOverrides,
          dailyYields: nextYields,
          closedSessions: nextClosed,
          savedSheets: nextSheets,
          herd: nextHerd,
          expenses: nextExpenses,
          extraIncomes: nextIncomes,
          payments: nextPayments,
          audit: prev.audit.map((a) => (a.id === auditId ? { ...a, undone: true } : a)),
          lastUpdatedAt: new Date().toISOString()
        };
      });

      if (revertedTitle) showToast(`Undone: ${revertedTitle}`);
    },
    [showToast]
  );

  const updateSettings = useCallback((patch: Partial<FarmSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
      lastUpdatedAt: new Date().toISOString()
    }));
  }, []);

  const resetToDemoData = useCallback(() => {
    setData((prev) => ({ ...createSeedFarmData(), settings: prev.settings }));
    showToast('Loaded MS Farms demo data');
  }, [showToast]);

  const resetToCleanFarm = useCallback(() => {
    setData((prev) => createCleanEmptyFarmData(prev.settings));
    showToast('Started clean farm — 16 vet medicines kept ready!');
  }, [showToast]);

  const clearSelectiveData = useCallback(
    (opts: {
      customers?: boolean;
      herd?: boolean;
      savedSheets?: boolean;
      finances?: boolean;
      audit?: boolean;
      resetMedicines?: boolean;
    }) => {
      const labels: string[] = [];
      if (opts.customers) labels.push('Customers');
      if (opts.herd) labels.push('Herd');
      if (opts.savedSheets) labels.push('Saved Sheets');
      if (opts.finances) labels.push('Finances');
      if (opts.audit) labels.push('Activity Log');
      if (opts.resetMedicines) labels.push('Vet Medicines');
      if (labels.length === 0) return;

      setData((prev) => ({
        ...prev,
        customers: opts.customers ? [] : prev.customers,
        deliveryOverrides: opts.customers ? {} : prev.deliveryOverrides,
        billSent: opts.customers || opts.finances ? {} : prev.billSent,
        herd: opts.herd ? [] : prev.herd,
        savedSheets: opts.savedSheets ? [] : prev.savedSheets,
        closedSessions: opts.savedSheets ? {} : prev.closedSessions,
        dailyYields: opts.savedSheets ? {} : prev.dailyYields,
        expenses: opts.finances ? [] : prev.expenses,
        extraIncomes: opts.finances ? [] : prev.extraIncomes,
        payments: opts.finances ? [] : prev.payments,
        audit: opts.audit ? [] : prev.audit,
        medicines: opts.resetMedicines ? buildSeedMedicines() : prev.medicines,
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast(`Cleared: ${labels.join(', ')} ✓`);
    },
    [showToast]
  );

  const importJsonBackup = useCallback(
    (jsonStr: string) => {
      const parsed = JSON.parse(jsonStr) as Partial<FarmData>;
      if (!parsed.customers || !parsed.settings) throw new Error('Invalid MS Farms backup file');
      setData(migrateFarmData(parsed));
      showToast('Backup restored successfully ✓');
    },
    [showToast]
  );

  const connectGoogleCloud = useCallback(async () => {
    const user = await signInWithGoogle();
    if (user) showToast(`Cloud sync connected (${user.email})`);
  }, [showToast]);

  const disconnectGoogleCloud = useCallback(async () => {
    await signOutGoogle();
    showToast('Signed out of Firebase Cloud');
  }, [showToast]);

  return {
    data,
    activeDate,
    setActiveDate,
    activeSession,
    setActiveSession,
    shedFilter,
    setShedFilter,
    toast,
    showToast,
    cloudUser,
    firebaseReady,
    syncStatus,
    adjustDeliveryQty,
    toggleDeliveryOff,
    restoreDeliveryRegular,
    setMilkYield,
    setShedYield,
    closeAndAdvanceSession,
    deleteSavedSheet,
    toggleCloseSession,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    upsertCustomersBatch,
    addMedicine,
    updateMedicine,
    deleteMedicine,
    upsertMedicinesBatch,
    logBatchSchedule,
    rescheduleAnimalProtocol,
    logVaccine,
    addAnimal,
    updateAnimal,
    deleteAnimal,
    updateAnimalBreeding,
    moveAnimalShed,
    addExpense,
    deleteExpense,
    addExtraIncome,
    deleteExtraIncome,
    recordPayment,
    clearMonthPayments,
    markBillSent,
    commitAIDraft,
    undoAudit,
    updateSettings,
    resetToDemoData,
    resetToCleanFarm,
    clearSelectiveData,
    importJsonBackup,
    connectGoogleCloud,
    disconnectGoogleCloud
  };
}
