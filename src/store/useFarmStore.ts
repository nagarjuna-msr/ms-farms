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
      const cust = data.customers.find((c) => c.id === customerId);
      if (!cust) return;
      const key = overrideKey(date, session, customerId);
      const reg = session === 'morning' ? cust.morningRegular : cust.eveningRegular;
      const prevOv = data.deliveryOverrides[key];
      const prevQty = prevOv ? (prevOv.off ? 0 : prevOv.qty) : reg;
      const nextQty = Math.max(0, +(prevQty + delta).toFixed(1));
      const nextOff = nextQty === 0;

      mutateWithAudit(
        (prev) => {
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
              summary: `${cust.name}: ${nextOff ? 'Marked OFF' : `${nextQty.toFixed(1)} L`}`,
              diff: `${prevQty.toFixed(1)} L → ${nextOff ? 'OFF' : `${nextQty.toFixed(1)} L`}`,
              snapshot: { deliveryOverrides: { [key]: prevOv } }
            }
          };
        },
        `${cust.name}: ${nextOff ? 'Marked OFF' : `${nextQty.toFixed(1)} L`}`
      );
    },
    [activeDate, activeSession, data.customers, data.deliveryOverrides, mutateWithAudit]
  );

  const toggleDeliveryOff = useCallback(
    (customerId: string, date = activeDate, session = activeSession) => {
      const cust = data.customers.find((c) => c.id === customerId);
      if (!cust) return;
      const key = overrideKey(date, session, customerId);
      const reg = session === 'morning' ? cust.morningRegular : cust.eveningRegular;
      const prevOv = data.deliveryOverrides[key];
      const currentlyOff = prevOv?.off ?? false;
      const prevQty = prevOv ? (prevOv.off ? 0 : prevOv.qty) : reg;

      mutateWithAudit(
        (prev) => {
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
        `${cust.name} ${currentlyOff ? 'restored' : 'marked OFF'}`
      );
    },
    [activeDate, activeSession, data.customers, data.deliveryOverrides, mutateWithAudit]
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
      const prevClosed = data.closedSessions[date] ?? { morning: false, evening: false };
      const stats = getSessionStats(data, date, session, 'all');
      const yld = getSessionMilkYield(data, date, session);
      const sheetId = `sheet-${date}-${session}-${Date.now()}`;
      const rows = data.customers
        .filter((c) => c.active)
        .map((c) => {
          const eff = getEffectiveDelivery(data, date, session, c);
          const rate = getCustomerRate(c, data);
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

      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            closedSessions: {
              ...prev.closedSessions,
              [date]: { ...prevClosed, [session]: true }
            },
            savedSheets: [newSheet, ...(prev.savedSheets || [])].slice(0, 120)
          },
          entry: {
            source: 'manual',
            engineUsed: 'Session Close',
            shedContext: 'all',
            utterance: `Closed ${session} session (${date})`,
            summary: `Saved ${session === 'morning' ? 'Morning' : 'Evening'} sheet (${stats.delivered} L · ₹${stats.revenue.toLocaleString('en-IN')})`,
            diff: `${stats.delivered} L delivered · Moved to next session`,
            snapshot: {
              closedSessions: { [date]: prevClosed },
              savedSheetsAddedIds: [sheetId]
            }
          }
        }),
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
    [activeDate, activeSession, data, mutateWithAudit]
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
            snapshot: { closedSessions: { [date]: prevClosed } }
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
      const targetIdx = data.customers.findIndex((c) => c.id === id);

      const removedOverrides: Record<string, (typeof data.deliveryOverrides)[string]> = {};
      for (const [k, v] of Object.entries(data.deliveryOverrides)) {
        if (k.endsWith(`_${id}`)) removedOverrides[k] = v;
      }

      setData((prev) => {
        const nextOverrides = { ...prev.deliveryOverrides };
        for (const k of Object.keys(nextOverrides)) {
          if (k.endsWith(`_${id}`)) delete nextOverrides[k];
        }
        return {
          ...prev,
          customers: prev.customers.filter((c) => c.id !== id),
          deliveryOverrides: nextOverrides,
          lastUpdatedAt: new Date().toISOString()
        };
      });

      showToast(`Deleted customer: ${target.name}`, undefined, () => {
        setData((prev) => {
          if (prev.customers.some((c) => c.id === target.id)) return prev;
          const restored = [...prev.customers];
          restored.splice(Math.min(targetIdx, restored.length), 0, target);
          return {
            ...prev,
            customers: restored,
            deliveryOverrides: { ...prev.deliveryOverrides, ...removedOverrides },
            lastUpdatedAt: new Date().toISOString()
          };
        });
        showToast(`Restored customer: ${target.name} ✓`);
      });
    },
    [data.customers, data.deliveryOverrides, showToast]
  );

  const upsertCustomersBatch = useCallback(
    (items: Array<Omit<Customer, 'id' | 'active'>>, mode: 'add' | 'update') => {
      if (items.length === 0) return;
      // Compute accurate toast counts cleanly against current snapshot (avoids React updater timing bug)
      const simList = [...data.customers];
      let added = 0;
      let updated = 0;
      for (const item of items) {
        const matchIdx =
          mode === 'update'
            ? simList.findIndex(
                (c) =>
                  c.name.toLowerCase() === item.name.toLowerCase() ||
                  (item.phone && c.phone && c.phone.replace(/\D/g, '') === item.phone.replace(/\D/g, ''))
              )
            : -1;
        if (matchIdx >= 0) updated++;
        else added++;
      }

      const batchTs = Date.now();
      setData((prev) => {
        const nextList = [...prev.customers];
        items.forEach((item, idx) => {
          const matchIdx =
            mode === 'update'
              ? nextList.findIndex(
                  (c) =>
                    c.name.toLowerCase() === item.name.toLowerCase() ||
                    (item.phone && c.phone && c.phone.replace(/\D/g, '') === item.phone.replace(/\D/g, ''))
                )
              : -1;
          if (matchIdx >= 0) {
            nextList[matchIdx] = { ...nextList[matchIdx], ...item, active: true };
          } else {
            nextList.unshift({
              ...item,
              id: `cust-imp-${batchTs}-${idx}-${Math.floor(Math.random() * 999)}`,
              active: true
            });
          }
        });
        return {
          ...prev,
          customers: nextList,
          settings: {
            ...prev.settings,
            googleSheetLastSync: `${todayISO()}, ${nowTimeLabel()}`
          },
          lastUpdatedAt: new Date().toISOString()
        };
      });
      showToast(`Customers synced: ${added} added${updated ? `, ${updated} updated` : ''} ✓`);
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
                medicineId: params.medicineId || undefined
              };
            } else {
              nextSchedules.push({
                id: `sch-${Date.now()}`,
                protocol: params.protocol,
                nextDueDate: params.nextDueDate,
                adultIntervalMonths: calf ? 3 : params.intervalMonths,
                calfIntervalMonths: calf ? params.intervalMonths : 1,
                medicineId: params.medicineId || undefined,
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
        doneDate: todayISO(),
        adultIntervalMonths: existing?.adultIntervalMonths ?? (isDeworm ? 3 : 6),
        calfIntervalMonths: existing?.calfIntervalMonths ?? (isDeworm ? 1 : 6),
        medicineId: existing?.medicineId ?? (isDeworm ? 'med-deworm' : undefined)
      });
    },
    [data.herd, logBatchSchedule]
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
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast('Expense deleted');
    },
    [showToast]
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
      setData((prev) => ({
        ...prev,
        extraIncomes: (prev.extraIncomes || []).filter((i) => i.id !== id),
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast('Income entry deleted');
    },
    [showToast]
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
        date: todayISO(),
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
    [data.customers, mutateWithAudit]
  );

  const clearMonthPayments = useCallback(
    (customerId: string, month: string) => {
      setData((prev) => ({
        ...prev,
        payments: prev.payments.filter((p) => !(p.customerId === customerId && p.month === month)),
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast('Marked unpaid');
    },
    [showToast]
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
              nextYields[activeDate] = {
                ...base,
                shed1: { ...base.shed1, [sess]: act.qty },
                buffalo: { ...buffBase, [sess]: act.qty },
                cow: { ...cowBase }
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
                  todayISO()
                );
                const nextDue = addMonthsISO(todayISO(), interval);
                const nextSchedules = [...(a.schedules || [])];
                if (existing) {
                  const idx = nextSchedules.indexOf(existing);
                  nextSchedules[idx] = {
                    ...existing,
                    lastDoneDate: todayISO(),
                    nextDueDate: nextDue,
                    history: [{ date: todayISO(), notes: 'Logged via AI' }, ...existing.history]
                  };
                } else {
                  nextSchedules.push({
                    id: `sch-ai-${Date.now()}`,
                    protocol: vName,
                    lastDoneDate: todayISO(),
                    nextDueDate: nextDue,
                    adultIntervalMonths: adultM,
                    calfIntervalMonths: calfM,
                    medicineId: isDeworm ? 'med-deworm' : undefined,
                    history: [{ date: todayISO(), notes: 'Logged via AI' }]
                  });
                }

                nextHerd = nextHerd.map((x) =>
                  x.id === a.id
                    ? syncAnimalEarliestVaccine({
                        ...x,
                        schedules: nextSchedules,
                        vaccinations: [
                          { id: `vac-ai-${Date.now()}`, name: vName, date: todayISO(), notes: 'Logged via AI' },
                          ...x.vaccinations
                        ]
                      })
                    : x
                );
                diffs.push(`${a.tag}: ${vName} Done (+${interval}m)`);
              }
            } else if (act.type === 'expense_add' && act.amount) {
              const expId = `exp-ai-${Date.now()}-${Math.floor(Math.random() * 999)}`;
              nextExpenses.unshift({
                id: expId,
                date: activeDate,
                shedId: 'shed1',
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
        if (snap?.closedSessions) Object.assign(nextClosed, snap.closedSessions);

        let nextHerd = prev.herd;
        if (snap?.animalPrev?.length) {
          const map = new Map(snap.animalPrev.map((a) => [a.id, a]));
          nextHerd = prev.herd.map((a) => map.get(a.id) ?? a);
        }

        const nextExpenses = snap?.expensesAddedIds?.length
          ? prev.expenses.filter((e) => !snap.expensesAddedIds!.includes(e.id))
          : prev.expenses;

        const nextIncomes = snap?.incomesAddedIds?.length
          ? (prev.extraIncomes || []).filter((i) => !snap.incomesAddedIds!.includes(i.id))
          : prev.extraIncomes;

        const nextSheets = snap?.savedSheetsAddedIds?.length
          ? (prev.savedSheets || []).filter((s) => !snap.savedSheetsAddedIds!.includes(s.id))
          : prev.savedSheets;

        const nextPayments = snap?.paymentsAddedIds?.length
          ? prev.payments.filter((p) => !snap.paymentsAddedIds!.includes(p.id))
          : prev.payments;

        return {
          ...prev,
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
