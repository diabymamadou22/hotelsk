import { useCallback, useEffect, useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { unlockAudio } from '../../lib/alarmSound';
import { hashPin, verifyPinWithRole } from '../../lib/pinAuth';
import { BRAND_IMAGES } from '../../lib/seedData';
import { StaffMember, StaffRole } from '../../lib/simpleStore';

const MAX_PIN = 8;

export interface ActiveStaffSession {
  id: string;
  name: string;
  role: StaffRole;
}

export function SimplePinGate({
  hotelName,
  staff = [],
  onUnlock,
}: {
  hotelName: string;
  staff?: StaffMember[];
  onUnlock: (session: ActiveStaffSession) => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const pushDigit = useCallback((d: string) => {
    setError(null);
    setPin((prev) => (prev.length >= MAX_PIN ? prev : `${prev}${d}`));
  }, []);

  const popDigit = useCallback(() => {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, []);

  const clearPin = useCallback(() => {
    setError(null);
    setPin('');
  }, []);

  const submitPin = useCallback(async () => {
    if (pin.length < 4 || checking) {
      if (pin.length < 4) setError('Saisissez au moins 4 chiffres.');
      return;
    }
    unlockAudio();
    setChecking(true);
    setError(null);

    // 1. Check custom named staff PINs first
    const activeStaff = staff.filter((m) => m.active);
    if (activeStaff.length > 0) {
      const candidateHash = await hashPin(pin);
      const member = activeStaff.find((m) => m.pinHash === candidateHash);
      if (member) {
        setChecking(false);
        onUnlock({ id: member.id, name: member.name, role: member.role });
        return;
      }
    }

    // 2. Fallback to built-in role PINs (00223 = Gérant, 11223 = Réception)
    const matchedRole = await verifyPinWithRole(pin);
    setChecking(false);
    if (!matchedRole) {
      setError('Code PIN incorrect.');
      setPin('');
      return;
    }
    onUnlock({
      id: matchedRole === 'super_admin' ? 'default-gerant' : 'default-reception',
      name: matchedRole === 'super_admin' ? 'Gérant' : 'Réception',
      role: matchedRole === 'super_admin' ? 'gerant' : 'reception',
    });
  }, [pin, checking, staff, onUnlock]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        popDigit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        clearPin();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        submitPin();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pushDigit, popDigit, clearPin, submitPin]);

  return (
    <div className="min-h-[100dvh] w-full bg-[#F6F7F9] text-[#111827] grid lg:grid-cols-12 items-stretch overflow-x-hidden">
      {/* Left bright architectural hospitality visual */}
      <div className="relative hidden lg:flex lg:col-span-7 overflow-hidden bg-[#E5E7EB]">
        <img
          src={BRAND_IMAGES.suiteChampagne}
          alt="Suite L'Écrin"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111827]/75 via-[#111827]/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-12 max-w-xl">
          <h1 className="font-display text-5xl text-white font-semibold tracking-tight leading-[1.08] mb-3">
            Vos chambres, à la minute près.
          </h1>
          <p className="text-sm text-white/85 leading-relaxed">
            Choisissez la durée du séjour, suivez le décompte en direct et recevez une alerte sonore et visuelle dès que l’heure est arrivée.
          </p>
        </div>
      </div>

      {/* Right clean white keypad panel */}
      <div className="lg:col-span-5 flex flex-col justify-between px-5 sm:px-10 lg:px-12 py-5 sm:py-10 lg:py-12 pt-safe pb-safe px-safe bg-white lg:border-l border-[#E5E7EB]">
        <div className="flex items-center justify-between">
          <span className="font-display text-2xl font-bold tracking-tight text-[#111827] whitespace-nowrap truncate">
            {hotelName}
          </span>
        </div>

        <div className="w-full max-w-xs mx-auto my-4 sm:my-8 space-y-5 sm:space-y-6">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#111827] tracking-tight">
              Code d’accès
            </h2>
            <p className="text-sm text-[#6B7280] mt-1">
              Saisissez votre code PIN personnel (Gérant ou Réception).
            </p>
          </div>

          <div className="bg-[#F6F7F9] border border-[#E5E7EB] rounded-2xl py-5 px-4 flex flex-col items-center gap-2.5">
            <div className="flex items-center gap-3 min-h-[20px]">
              {Array.from({ length: Math.max(5, pin.length) }).map((_, idx) => (
                <span
                  key={idx}
                  className={`w-3.5 h-3.5 rounded-full border-2 transition-all duration-150 ${
                    idx < pin.length
                      ? 'bg-[#111827] border-[#111827] scale-105'
                      : 'bg-white border-[#CBD5E1]'
                  }`}
                />
              ))}
            </div>
            <p className={`text-xs min-h-[16px] ${error ? 'text-[#DC2626] font-medium' : 'text-[#6B7280]'}`}>
              {error || 'Gérant : 00223 · Réception : 11223'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => pushDigit(d)}
                className="h-14 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xl font-mono font-semibold text-[#111827] hover:bg-[#EFF1F5] hover:border-[#CBD5E1] active:scale-[0.97] transition-all tabular-nums"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={clearPin}
              className="h-14 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9] active:scale-[0.97] transition-all"
            >
              Effacer
            </button>
            <button
              type="button"
              onClick={() => pushDigit('0')}
              className="h-14 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xl font-mono font-semibold text-[#111827] hover:bg-[#EFF1F5] hover:border-[#CBD5E1] active:scale-[0.97] transition-all tabular-nums"
            >
              0
            </button>
            <button
              type="button"
              onClick={popDigit}
              aria-label="Effacer le dernier chiffre"
              className="h-14 rounded-xl bg-white border border-[#E5E7EB] text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9] flex items-center justify-center active:scale-[0.97] transition-all"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={submitPin}
            disabled={checking || pin.length < 4}
            className="w-full h-12 rounded-xl bg-[#111827] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#1F2937] disabled:opacity-40 disabled:pointer-events-none active:scale-[0.99] transition-all"
          >
            <Lock className="w-4 h-4" />
            <span>{checking ? 'Vérification…' : 'Déverrouiller'}</span>
          </button>
        </div>

        <p className="text-xs text-[#6B7280] text-center lg:text-left">
          © {new Date().getFullYear()} {hotelName}
        </p>
      </div>
    </div>
  );
}
