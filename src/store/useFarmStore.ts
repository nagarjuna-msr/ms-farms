import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AIDraft,
  Animal,
  AuditEntry,
  Customer,
  Expense,
  ExpenseCategory,
  ExpenseShed,
  FarmData,
  FarmSettings,
  Payment,
  SessionType,
  ShedFilter,
  ShedId
} from '../types';
import { addDaysISO, createCleanEmptyFarmData, createSeedFarmData, todayISO } from '../data/seed';
import { getShedName, overrideKey } from '../utils/farmMath';
import {
  initFirebaseIfConfigured,
  pullFarmFromCloud,
  pushFarmToCloud,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuth
} from '../services/firebaseSync';

const STORAGE_KEY = 'ms_farms_pwa_v1';

function loadInitialData(): FarmData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FarmData;
      if (parsed && parsed.settings && Array.isArray(parsed.customers)) {
        return parsed;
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
  const [toast, setToast] = useState<{ message: string; auditId?: string } | null>(null);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [firebaseReady, setFirebaseReady] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'offline'>('local');
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string, auditId?: string) => {
    setToast({ message, auditId });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  // Save locally on every change + debounce cloud push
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

  // Initialize Firebase when configured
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
          setData(remote);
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
              shedContext: cust.shedId,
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
          if (currentlyOff) {
            delete nextOverrides[key];
          } else {
            nextOverrides[key] = { off: true, qty: 0 };
          }
          return {
            next: { ...prev, deliveryOverrides: nextOverrides },
            entry: {
              source: 'manual',
              engineUsed: 'Manual Tap',
              shedContext: cust.shedId,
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
              shedContext: cust.shedId,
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

  // ==================== SHED YIELD & SESSION CLOSE ====================
  const setShedYield = useCallback(
    (shedId: ShedId, liters: number, date = activeDate, session = activeSession) => {
      const prevDay = data.dailyYields[date];
      const base = prevDay ?? {
        shed1: { morning: 35.5, evening: 25.0 },
        shed2: { morning: 26.0, evening: 19.0 }
      };
      const prevVal = base[shedId][session];
      const clean = Math.max(0, +liters.toFixed(1));
      const shedLabel = getShedName(data, shedId);

      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            dailyYields: {
              ...prev.dailyYields,
              [date]: {
                shed1: { ...base.shed1 },
                shed2: { ...base.shed2 },
                [shedId]: { ...base[shedId], [session]: clean }
              }
            }
          },
          entry: {
            source: 'manual',
            engineUsed: 'Manual Tap',
            shedContext: shedId,
            utterance: `Updated ${shedLabel} ${session} milk yield`,
            summary: `${shedLabel} ${session} yield: ${clean} L`,
            diff: `${prevVal} L → ${clean} L`,
            snapshot: { dailyYields: { [date]: prevDay } }
          }
        }),
        `${shedLabel} yield saved: ${clean} L`
      );
    },
    [activeDate, activeSession, data, mutateWithAudit]
  );

  const toggleCloseSession = useCallback(
    (close: boolean, date = activeDate, session = activeSession) => {
      const prevClosed = data.closedSessions[date] ?? { morning: false, evening: false };
      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            closedSessions: {
              ...prev.closedSessions,
              [date]: { ...prevClosed, [session]: close }
            }
          },
          entry: {
            source: 'manual',
            engineUsed: 'Slide Confirm',
            shedContext: shedFilter,
            utterance: `${close ? 'Closed' : 'Reopened'} ${session} session (${date})`,
            summary: `${session === 'morning' ? 'Morning' : 'Evening'} session ${close ? 'closed' : 'reopened'}`,
            diff: close ? 'Open → Closed ✓' : 'Closed → Open',
            snapshot: { closedSessions: { [date]: prevClosed } }
          }
        }),
        `${session === 'morning' ? 'Morning' : 'Evening'} session ${close ? 'closed ✓' : 'reopened'}`
      );
    },
    [activeDate, activeSession, data.closedSessions, mutateWithAudit, shedFilter]
  );

  // ==================== CUSTOMER CRUD & BULK ADD ====================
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
      showToast('Customer updated');
    },
    [showToast]
  );

  const bulkAddCustomers = useCallback(
    (lines: string, defaultShed: ShedId) => {
      const parsed: Customer[] = [];
      lines
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .forEach((line, idx) => {
          // Format: Name, MilkType(B/C), MorningL, EveningL, Phone, Lane
          const parts = line.split(',').map((p) => p.trim());
          const name = parts[0];
          if (!name) return;
          const milkType = /^c/i.test(parts[1] || '') ? 'cow' : 'buffalo';
          const morningRegular = parseFloat(parts[2] || '1') || 1;
          const eveningRegular = parts[3] !== undefined ? parseFloat(parts[3]) || 0 : 0.5;
          const phone = parts[4] || '';
          const lane = parts[5] || (defaultShed === 'shed1' ? 'Route 1' : 'Route 2');
          parsed.push({
            id: `cust-bulk-${Date.now()}-${idx}`,
            name,
            phone,
            lane,
            shedId: defaultShed,
            milkType,
            morningRegular,
            eveningRegular,
            active: true
          });
        });

      if (parsed.length === 0) return;
      setData((prev) => ({
        ...prev,
        customers: [...parsed, ...prev.customers],
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast(`Added ${parsed.length} customers to ${getShedName(data, defaultShed)}`);
    },
    [data, showToast]
  );

  // ==================== HERD & VACCINATIONS ====================
  const logVaccine = useCallback(
    (animalId: string, vaccineName?: string, nextDueDays = 90) => {
      const animal = data.herd.find((a) => a.id === animalId);
      if (!animal) return;
      const vName = vaccineName || animal.nextVaccineName;
      const prevAnimal = { ...animal, vaccinations: [...animal.vaccinations] };

      mutateWithAudit(
        (prev) => ({
          next: {
            ...prev,
            herd: prev.herd.map((a) =>
              a.id === animalId
                ? {
                    ...a,
                    nextVaccineDue: addDaysISO(todayISO(), nextDueDays),
                    vaccinations: [
                      { id: `vac-${Date.now()}`, name: vName, date: todayISO(), notes: 'Recorded via MS Farms' },
                      ...a.vaccinations
                    ]
                  }
                : a
            )
          },
          entry: {
            source: 'manual',
            engineUsed: 'Manual Tap',
            shedContext: animal.shedId,
            utterance: `Logged ${vName} for ${animal.tag} (${animal.name})`,
            summary: `Vaccine done: ${animal.tag} (${animal.name})`,
            diff: `${vName} → Next due in ${nextDueDays}d`,
            snapshot: { animalPrev: [prevAnimal] }
          }
        }),
        `Vaccine logged for ${animal.tag} (${animal.name})`
      );
    },
    [data.herd, mutateWithAudit]
  );

  const addAnimal = useCallback(
    (animal: Omit<Animal, 'id' | 'sparkline' | 'vaccinations'>): Animal => {
      const newAnimal: Animal = {
        ...animal,
        id: `animal-${Date.now()}`,
        sparkline: Array(7).fill(animal.dailyYieldL),
        vaccinations: []
      };
      setData((prev) => ({
        ...prev,
        herd: [newAnimal, ...prev.herd],
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast(`Added ${newAnimal.tag} (${newAnimal.name}) to ${getShedName(data, newAnimal.shedId)}`);
      return newAnimal;
    },
    [data, showToast]
  );

  const moveAnimalShed = useCallback(
    (animalId: string, newShed: ShedId) => {
      setData((prev) => ({
        ...prev,
        herd: prev.herd.map((a) => (a.id === animalId ? { ...a, shedId: newShed } : a)),
        lastUpdatedAt: new Date().toISOString()
      }));
      showToast(`Moved animal to ${getShedName(data, newShed)}`);
    },
    [data, showToast]
  );

  // ==================== EXPENSES & PAYMENTS ====================
  const addExpense = useCallback(
    (exp: { shedId: ExpenseShed; category: ExpenseCategory; amount: number; note: string; date?: string }) => {
      const id = `exp-${Date.now()}-${Math.floor(Math.random() * 999)}`;
      const entry: Expense = {
        id,
        date: exp.date || activeDate,
        shedId: exp.shedId,
        category: exp.category,
        amount: Math.round(exp.amount),
        note: exp.note || exp.category
      };
      mutateWithAudit(
        (prev) => ({
          next: { ...prev, expenses: [entry, ...prev.expenses] },
          entry: {
            source: 'manual',
            engineUsed: 'Manual Tap',
            shedContext: exp.shedId === 'both' ? 'all' : exp.shedId,
            utterance: `Expense: ${exp.category} (${getShedName(prev, exp.shedId)})`,
            summary: `Logged ₹${entry.amount.toLocaleString('en-IN')} · ${exp.category}`,
            diff: `+₹${entry.amount.toLocaleString('en-IN')} (${getShedName(prev, exp.shedId)})`,
            snapshot: { expensesAddedIds: [id] }
          }
        }),
        `Expense ₹${entry.amount.toLocaleString('en-IN')} saved`
      );
    },
    [activeDate, mutateWithAudit]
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
            engineUsed: 'Manual Tap',
            shedContext: cust.shedId,
            utterance: `Payment from ${cust.name} (${method})`,
            summary: `Received ₹${payment.amount.toLocaleString('en-IN')} from ${cust.name}`,
            diff: `+₹${payment.amount.toLocaleString('en-IN')} (${method})`,
            snapshot: { paymentsAddedIds: [id] }
          }
        }),
        `Received ₹${payment.amount.toLocaleString('en-IN')} from ${cust.name}`
      );
    },
    [data.customers, mutateWithAudit]
  );

  // ==================== COMMIT AI DRAFT (MULTI-ACTION + ATOMIC UNDO!) ====================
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
              const sid: ShedId = act.shedId === 'shed2' ? 'shed2' : 'shed1';
              if (!(activeDate in snapYields)) snapYields[activeDate] = prev.dailyYields[activeDate];
              const base = nextYields[activeDate] ?? {
                shed1: { morning: 35.5, evening: 25.0 },
                shed2: { morning: 26.0, evening: 19.0 }
              };
              nextYields[activeDate] = {
                shed1: { ...base.shed1 },
                shed2: { ...base.shed2 },
                [sid]: { ...base[sid], [sess]: act.qty }
              };
              diffs.push(`${getShedName(prev, sid)} yield → ${act.qty} L`);
            } else if (act.type === 'vaccine_log' && act.animalId) {
              const a = nextHerd.find((x) => x.id === act.animalId);
              if (a) {
                snapAnimals.push({ ...a, vaccinations: [...a.vaccinations] });
                const vName = act.vaccineName || a.nextVaccineName;
                nextHerd = nextHerd.map((x) =>
                  x.id === a.id
                    ? {
                        ...x,
                        nextVaccineDue: addDaysISO(todayISO(), 90),
                        vaccinations: [
                          { id: `vac-ai-${Date.now()}`, name: vName, date: todayISO(), notes: 'Logged via AI' },
                          ...x.vaccinations
                        ]
                      }
                    : x
                );
                diffs.push(`${a.tag}: ${vName} Done`);
              }
            } else if (act.type === 'expense_add' && act.amount) {
              const expId = `exp-ai-${Date.now()}-${Math.floor(Math.random() * 999)}`;
              const sid: ExpenseShed = act.shedId || (shedFilter === 'all' ? 'shed1' : shedFilter);
              nextExpenses.unshift({
                id: expId,
                date: activeDate,
                shedId: sid,
                category: act.category || 'Feed (దాణా)',
                amount: Math.round(act.amount),
                note: act.note || draft.utterance
              });
              addedExpIds.push(expId);
              diffs.push(`${act.category || 'Expense'} (${getShedName(prev, sid)}): +₹${Math.round(act.amount)}`);
            }
          }

          return {
            next: {
              ...prev,
              deliveryOverrides: nextOverrides,
              dailyYields: nextYields,
              herd: nextHerd,
              expenses: nextExpenses,
              apiCostToday:
                draft.engineLabel.includes('Decision-2')
                  ? +(prev.apiCostToday + 0.01).toFixed(2)
                  : draft.engineLabel.includes('Gemini')
                    ? +(prev.apiCostToday + 0.04).toFixed(2)
                    : prev.apiCostToday
            },
            entry: {
              source: draft.source,
              engineUsed: draft.engineLabel,
              shedContext: shedFilter,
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
    [activeDate, activeSession, mutateWithAudit, shedFilter]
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
          Object.assign(nextClosed, snap.closedSessions);
        }

        let nextHerd = prev.herd;
        if (snap?.animalPrev?.length) {
          const map = new Map(snap.animalPrev.map((a) => [a.id, a]));
          nextHerd = prev.herd.map((a) => map.get(a.id) ?? a);
        }

        const nextExpenses = snap?.expensesAddedIds?.length
          ? prev.expenses.filter((e) => !snap.expensesAddedIds!.includes(e.id))
          : prev.expenses;

        const nextPayments = snap?.paymentsAddedIds?.length
          ? prev.payments.filter((p) => !snap.paymentsAddedIds!.includes(p.id))
          : prev.payments;

        return {
          ...prev,
          deliveryOverrides: nextOverrides,
          dailyYields: nextYields,
          closedSessions: nextClosed,
          herd: nextHerd,
          expenses: nextExpenses,
          payments: nextPayments,
          audit: prev.audit.map((a) => (a.id === auditId ? { ...a, undone: true } : a)),
          lastUpdatedAt: new Date().toISOString()
        };
      });

      if (revertedTitle) showToast(`Undone: ${revertedTitle}`);
    },
    [showToast]
  );

  // ==================== SETTINGS, BACKUP & CLOUD ====================
  const updateSettings = useCallback(
    (patch: Partial<FarmSettings>) => {
      setData((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
        lastUpdatedAt: new Date().toISOString()
      }));
    },
    []
  );

  const resetToDemoData = useCallback(() => {
    setData((prev) => ({ ...createSeedFarmData(), settings: prev.settings }));
    showToast('Loaded MS Farms 1 & 2 demo data');
  }, [showToast]);

  const resetToCleanFarm = useCallback(() => {
    setData((prev) => createCleanEmptyFarmData(prev.settings));
    showToast('Cleared to empty farm — ready for your real records!');
  }, [showToast]);

  const importJsonBackup = useCallback(
    (jsonStr: string) => {
      const parsed = JSON.parse(jsonStr) as FarmData;
      if (!parsed.customers || !parsed.settings) throw new Error('Invalid MS Farms backup file');
      setData(parsed);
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
    setShedYield,
    toggleCloseSession,
    addCustomer,
    updateCustomer,
    bulkAddCustomers,
    logVaccine,
    addAnimal,
    moveAnimalShed,
    addExpense,
    recordPayment,
    commitAIDraft,
    undoAudit,
    updateSettings,
    resetToDemoData,
    resetToCleanFarm,
    importJsonBackup,
    connectGoogleCloud,
    disconnectGoogleCloud
  };
}
