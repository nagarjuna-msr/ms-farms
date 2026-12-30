import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Plus, Syringe, X } from 'lucide-react';
import type { Animal, AnimalType, FarmData, ShedFilter, ShedId } from '../types';
import { addDaysISO, todayISO } from '../data/seed';
import { getAnimalVaccineStatus, getHerdVaccineSummary, getShedName } from '../utils/farmMath';

interface HerdViewProps {
  data: FarmData;
  shedFilter: ShedFilter;
  onLogVaccine: (animalId: string, vaccineName?: string, nextDueDays?: number) => void;
  onAddAnimal: (animal: Omit<Animal, 'id' | 'sparkline' | 'vaccinations'>) => void;
  onMoveAnimalShed: (animalId: string, newShed: ShedId) => void;
}

const Sparkline: React.FC<{ values: number[]; color: string }> = ({ values, color }) => {
  if (!values || values.every((v) => v === 0)) {
    return <div className="text-[11px] font-medium text-[var(--ink-faint)]">Non-milking / Calf</div>;
  }
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 0.8);
  const pts = values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * 100 : 50;
      const y = 24 - ((v - min) / span) * 18;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox="0 0 100 28" className="w-full h-7 overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={pts} />
    </svg>
  );
};

export const HerdView: React.FC<HerdViewProps> = ({
  data,
  shedFilter,
  onLogVaccine,
  onAddAnimal,
  onMoveAnimalShed
}) => {
  const [filter, setFilter] = useState<'all' | 'Buffalo' | 'Cow' | 'Calf' | 'due'>('all');
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [addOpen, setAddOpen] = useState(false);

  // Add cattle form state
  const [tag, setTag] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<AnimalType>('Buffalo');
  const [shedId, setShedId] = useState<ShedId>(shedFilter === 'shed2' ? 'shed2' : 'shed1');
  const [breed, setBreed] = useState('Murrah');
  const [dailyYieldL, setDailyYieldL] = useState('4.5');
  const [nextVaccineName, setNextVaccineName] = useState('FMD Booster');
  const [nextVaccineDue, setNextVaccineDue] = useState(addDaysISO(todayISO(), 60));

  const summary = useMemo(() => getHerdVaccineSummary(data, shedFilter), [data, shedFilter]);

  const filtered = useMemo(() => {
    return data.herd.filter((a) => {
      if (shedFilter !== 'all' && a.shedId !== shedFilter) return false;
      if (filter === 'due') return getAnimalVaccineStatus(a).status !== 'clear';
      if (filter !== 'all' && a.type !== filter) return false;
      return true;
    });
  }, [data.herd, shedFilter, filter]);

  const toggleFlip = (id: string) => {
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSaveAnimal = (e: React.FormEvent) => {
    e.preventDefault();
    const nextNum = data.herd.length + 1;
    onAddAnimal({
      tag: tag.trim() || `MS-${String(nextNum).padStart(2, '0')}`,
      name: name.trim() || `Animal ${nextNum}`,
      shedId,
      type,
      breed: breed.trim() || type,
      dailyYieldL: type === 'Calf' ? 0 : Math.max(0, parseFloat(dailyYieldL) || 0),
      calvingStatus: type === 'Calf' ? 'Growing Calf' : 'Milking · Healthy',
      nextVaccineName: nextVaccineName.trim() || 'FMD Booster',
      nextVaccineDue
    });
    setTag('');
    setName('');
    setAddOpen(false);
  };

  return (
    <div className="space-y-3 anim-in">
      {/* Vaccine Alert Header */}
      {summary.alertTotal > 0 ? (
        <div
          className="rounded-2xl p-3 flex items-center justify-between gap-2"
          style={{ background: 'var(--clay-wash)', border: '1px solid rgba(192,73,47,0.28)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
              style={{ background: 'var(--clay)' }}
            >
              <Syringe className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--clay)]">
                {summary.overdue} Overdue · {summary.due} Vaccines Due Soon
              </div>
              <div className="text-[11px] text-[var(--ink-soft)] truncate">
                {getShedName(data, shedFilter)} · Tap any card to flip &amp; log
              </div>
            </div>
          </div>
          <button
            onClick={() => setFilter(filter === 'due' ? 'all' : 'due')}
            className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0"
            style={{ background: 'var(--porcelain)', color: 'var(--clay)' }}
          >
            {filter === 'due' ? 'Show All' : 'Due'}
          </button>
        </div>
      ) : (
        <div
          className="rounded-2xl p-3 flex items-center justify-between"
          style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
        >
          <div className="flex items-center gap-2 text-xs font-bold">
            <Check className="w-4 h-4" />
            All {summary.totalCattle} cattle vaccinations up to date!
          </div>
        </div>
      )}

      {/* Filter Bar + Add Animal */}
      <div className="flex items-center gap-2">
        <div className="ms-well grid grid-cols-5 p-1 rounded-[14px] flex-1">
          {(
            [
              { id: 'all', label: `All ${summary.totalCattle}` },
              { id: 'Buffalo', label: 'Buff' },
              { id: 'Cow', label: 'Cow' },
              { id: 'Calf', label: 'Calf' },
              { id: 'due', label: `Due (${summary.alertTotal})` }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className="py-1.5 px-1 rounded-[11px] text-[11px] font-semibold transition-all"
              style={{
                background: filter === tab.id ? 'var(--porcelain)' : 'transparent',
                color: filter === tab.id ? 'var(--ink)' : 'var(--ink-soft)',
                boxShadow: filter === tab.id ? '0 1px 3px rgba(60,46,20,0.12)' : 'none'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => {
            setShedId(shedFilter === 'shed2' ? 'shed2' : 'shed1');
            setAddOpen(true);
          }}
          className="h-9 px-3 rounded-[14px] text-xs font-bold inline-flex items-center gap-1 shrink-0"
          style={{ background: 'var(--ink)', color: 'var(--porcelain)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </div>

      {/* 2-Column 3D Flip Grid */}
      {filtered.length === 0 ? (
        <div className="ms-card p-6 text-center text-xs text-[var(--ink-soft)]">
          No animals match this filter.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          {filtered.map((a) => {
            const vac = getAnimalVaccineStatus(a);
            const ringColor =
              vac.status === 'overdue'
                ? 'var(--clay)'
                : vac.status === 'due'
                  ? 'var(--gold)'
                  : 'var(--emerald)';
            const chipBg =
              vac.status === 'overdue'
                ? 'var(--clay-wash)'
                : vac.status === 'due'
                  ? 'var(--gold-wash)'
                  : 'var(--emerald-wash)';
            const isS1 = a.shedId === 'shed1';
            const lastVac = a.vaccinations[0];
            const isFlipped = !!flippedIds[a.id];

            return (
              <div key={a.id} className="flip-scene cursor-pointer" onClick={() => toggleFlip(a.id)}>
                <div className={`flip-card ${isFlipped ? 'flipped' : ''}`}>
                  {/* FRONT FACE */}
                  <div className="flip-face ms-card p-3 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-serif-display text-sm font-bold leading-none text-[var(--ink)]">
                            {a.tag}
                          </span>
                          <span
                            className="px-1.5 py-0.2 rounded text-[9px] font-bold"
                            style={{
                              background: isS1 ? 'var(--shed1-wash)' : 'var(--shed2-wash)',
                              color: isS1 ? 'var(--shed1)' : 'var(--shed2)'
                            }}
                          >
                            {isS1 ? 'S1' : 'S2'}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[var(--ink-soft)] truncate mt-1">
                          {a.name}
                        </div>
                      </div>

                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                        style={{
                          border: `2.5px solid ${ringColor}`,
                          background: 'var(--canvas)',
                          color: 'var(--ink)'
                        }}
                      >
                        {a.type[0]}
                      </div>
                    </div>

                    <div className="my-1">
                      <div className="flex items-baseline justify-between mb-0.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
                          7d Yield
                        </span>
                        <span className="text-xs font-bold tabular text-[var(--ink)]">
                          {a.dailyYieldL > 0 ? `${a.dailyYieldL} L/d` : a.type}
                        </span>
                      </div>
                      <Sparkline values={a.sparkline} color={a.type === 'Buffalo' ? '#4A4458' : '#E5A32B'} />
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold truncate"
                        style={{ background: chipBg, color: ringColor }}
                      >
                        {vac.label}
                      </span>
                      <span className="text-[10px] font-medium text-[var(--ink-faint)]">Flip ↻</span>
                    </div>
                  </div>

                  {/* BACK FACE */}
                  <div className="flip-face flip-back p-3 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-serif-display text-xs font-bold truncate">
                        {a.tag} · {a.name}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveAnimalShed(a.id, isS1 ? 'shed2' : 'shed1');
                        }}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0"
                        style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                        title="Move to other shed"
                      >
                        <ArrowLeftRight className="w-2.5 h-2.5" />
                        {isS1 ? '→S2' : '→S1'}
                      </button>
                    </div>

                    <div className="space-y-1.5 my-1 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full shrink-0 bg-[var(--emerald)]" />
                        <span className="truncate text-[var(--ink-soft)]">
                          Done: <strong className="text-[var(--ink)]">{lastVac ? lastVac.name : 'None'}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            border: `1.5px solid ${ringColor}`,
                            background: vac.status === 'clear' ? 'var(--emerald)' : 'transparent'
                          }}
                        />
                        <span className="truncate text-[var(--ink-soft)]">
                          Next: <strong style={{ color: ringColor }}>{a.nextVaccineName}</strong>
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--ink-soft)] truncate">
                        {a.breed} · {a.calvingStatus}
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onLogVaccine(a.id);
                        toggleFlip(a.id);
                      }}
                      className="w-full py-1.5 rounded-xl text-[11px] font-bold transition-transform active:scale-95"
                      style={{
                        background: vac.status === 'clear' ? 'var(--emerald-wash)' : 'var(--emerald)',
                        color: vac.status === 'clear' ? 'var(--emerald)' : '#FFFDF9'
                      }}
                    >
                      {vac.status === 'clear' ? `Log ${a.nextVaccineName} Early` : `Mark ${a.nextVaccineName} Done`}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Cattle Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          style={{ background: 'rgba(30,42,33,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setAddOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 space-y-3.5"
            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-lg font-bold">Add Buffalo / Cow / Calf</h3>
              <button
                onClick={() => setAddOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAnimal} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  placeholder={`Tag (e.g. MS-${data.herd.length + 1})`}
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name (e.g. Ganga)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={shedId}
                  onChange={(e) => setShedId(e.target.value as ShedId)}
                  className="px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <option value="shed1">{data.settings.sheds.shed1.name}</option>
                  <option value="shed2">{data.settings.sheds.shed2.name}</option>
                </select>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as AnimalType)}
                  className="px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                >
                  <option value="Buffalo">Buffalo</option>
                  <option value="Cow">Cow</option>
                  <option value="Calf">Calf</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={breed}
                  onChange={(e) => setBreed(e.target.value)}
                  placeholder="Breed (e.g. Murrah)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
                <input
                  type="number"
                  step="0.5"
                  value={dailyYieldL}
                  onChange={(e) => setDailyYieldL(e.target.value)}
                  disabled={type === 'Calf'}
                  placeholder="Daily Milk (L)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-bold tabular outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={nextVaccineName}
                  onChange={(e) => setNextVaccineName(e.target.value)}
                  placeholder="Next Vaccine (FMD / HS+BQ)"
                  className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
                <input
                  type="date"
                  value={nextVaccineDue}
                  onChange={(e) => setNextVaccineDue(e.target.value)}
                  className="px-3 py-2.5 rounded-2xl text-xs font-semibold outline-none"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                Save to Herd ✓
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
