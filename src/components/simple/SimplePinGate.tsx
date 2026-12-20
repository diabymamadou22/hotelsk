import { useCallback, useEffect, useRef, useState } from 'react';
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
  const attemptRef = useRef(0);
  const unlockedRef = useRef(false);

  const matchPin = useCallback(
    async (candidate: string): Promise<ActiveStaffSession | null> => {
      const activeStaff = staff.filter((m) => m.active);
      if (activeStaff.length > 0) {
        const candidateHash = await hashPin(candidate);
        const member = activeStaff.find((m) => m.pinHash === candidateHash);
        if (member) {
          return { id: member.id, name: member.name, role: member.role };
        }
      }
      const matchedRole = await verifyPinWithRole(candidate);
      if (!matchedRole) return null;
      return {
        id: matchedRole === 'super_admin' ? 'default-gerant' : 'default-reception',
        name: matchedRole === 'super_admin' ? 'Gérant' : 'Réception',
        role: matchedRole === 'super_admin' ? 'gerant' : 'reception',
      };
    },
    [staff]
  );

  const pushDigit = useCallback((d: string) => {
    if (unlockedRef.current) return;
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
    if (unlockedRef.current || pin.length < 4 || checking) {
      if (pin.length < 4) setError('4 chiffres minimum.');
      return;
    }
    unlockAudio();
    const attempt = ++attemptRef.current;
    setChecking(true);
    setError(null);

    const session = await matchPin(pin);
    if (attempt !== attemptRef.current) return;
    setChecking(false);
    if (!session) {
      setError('Code PIN incorrect.');
      setPin('');
      return;
    }
    unlockedRef.current = true;
    onUnlock(session);
  }, [pin, checking, matchPin, onUnlock]);

  // Auto-unlock instantly as soon as a valid PIN (4 to 8 digits) is typed
  useEffect(() => {
    if (unlockedRef.current || pin.length < 4) return;
    const attempt = ++attemptRef.current;
    let cancelled = false;
    matchPin(pin).then((session) => {
      if (cancelled || attempt !== attemptRef.current || unlockedRef.current) return;
      if (session) {
        unlockedRef.current = true;
        unlockAudio();
        onUnlock(session);
      } else if (pin.length >= MAX_PIN) {
        setError('Code PIN incorrect.');
        setPin('');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pin, matchPin, onUnlock]);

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
          alt={hotelName}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111827]/75 via-[#111827]/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-8 max-w-lg flex items-center gap-3.5">
          <img
            src="/pwa-192x192.png"
            alt={hotelName}
            className="w-14 h-14 rounded-full object-cover shadow-lg shrink-0"
          />
          <h1 className="font-display text-4xl text-white font-semibold tracking-tight leading-tight">
            {hotelName}
          </h1>
        </div>
      </div>

      {/* Right clean white keypad panel */}
      <div className="lg:col-span-5 flex flex-col justify-between px-4 sm:px-8 py-4 sm:py-8 pt-safe pb-safe px-safe bg-white lg:border-l border-[#E5E7EB]">
        <div className="flex items-center gap-2.5">
          <img
            src="/pwa-192x192.png"
            alt={hotelName}
            className="w-9 h-9 rounded-full object-cover shrink-0 shadow-xs"
          />
          <span className="font-display text-xl font-bold tracking-tight text-[#111827] whitespace-nowrap truncate">
            {hotelName}
          </span>
        </div>

        <div className="w-full max-w-xs mx-auto my-3 sm:my-6 space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[#111827] tracking-tight text-center">
            Code PIN
          </h2>

          <div className="bg-[#F6F7F9] border border-[#E5E7EB] rounded-xl py-3.5 px-3 flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-3 min-h-[20px]" aria-label="Chiffres saisis">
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
            <p className="text-xs min-h-[16px] text-[#DC2626] font-medium">
              {error || ''}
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
            className="w-full h-11 rounded-xl bg-[#111827] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#1F2937] disabled:opacity-40 disabled:pointer-events-none active:scale-[0.99] transition-all"
          >
            <Lock className="w-4 h-4" />
            <span>{checking ? 'Vérification…' : 'Valider'}</span>
          </button>
        </div>

        <p className="text-xs text-[#6B7280] text-center lg:text-left">
          © {new Date().getFullYear()} {hotelName}
        </p>
      </div>
    </div>
  );
}
