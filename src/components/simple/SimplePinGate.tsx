import { useCallback, useEffect, useRef, useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { unlockAudio } from '../../lib/alarmSound';
import { hashPin, verifyPinWithRole } from '../../lib/pinAuth';
import { BRAND_IMAGES } from '../../lib/seedData';
import { StaffMember, StaffRole, StaffServiceScope } from '../../lib/simpleStore';

const MAX_PIN = 8;

export interface ActiveStaffSession {
  id: string;
  name: string;
  role: StaffRole;
  allowedServices?: StaffServiceScope[];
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
          return {
            id: member.id,
            name: member.name,
            role: member.role,
            ...(member.allowedServices && member.allowedServices.length > 0
              ? { allowedServices: member.allowedServices }
              : {}),
          };
        }
      }
      const matchedRole = await verifyPinWithRole(candidate);
      if (!matchedRole) return null;
      return {
        id:
          matchedRole === 'super_admin'
            ? 'default-gerant'
            : matchedRole === 'menage'
            ? 'default-menage'
            : 'default-reception',
        name:
          matchedRole === 'super_admin'
            ? 'Admin'
            : matchedRole === 'menage'
            ? 'Ménage'
            : 'Caissier',
        role:
          matchedRole === 'super_admin'
            ? 'gerant'
            : matchedRole === 'menage'
            ? 'menage'
            : 'reception',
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
    <div className="min-h-[100dvh] w-full bg-[#0B0D11] text-[#F8F6F1] grid lg:grid-cols-12 items-stretch overflow-x-hidden">
      {/* Left luxury hospitality visual */}
      <div className="relative hidden lg:flex lg:col-span-7 overflow-hidden bg-[#14171E]">
        <img
          src={BRAND_IMAGES.suiteChampagne}
          alt={hotelName}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D11] via-[#0B0D11]/35 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-9 max-w-lg flex items-center gap-4">
          <div className="w-14 h-14 rounded-full p-0.5 border border-[#D6B478]/50 bg-[#0B0D11]/60 shrink-0">
            <img
              src="/pwa-192x192.png"
              alt={hotelName}
              className="w-full h-full rounded-full object-cover shadow-lg"
            />
          </div>
          <h1 className="font-display text-4xl text-[#F8F6F1] font-semibold tracking-tight leading-tight">
            {hotelName}
          </h1>
        </div>
      </div>

      {/* Right obsidian & champagne keypad panel */}
      <div className="lg:col-span-5 flex flex-col justify-between px-4 sm:px-8 py-4 sm:py-8 pt-safe pb-safe px-safe bg-[#10131A] lg:border-l border-white/10 min-h-[100dvh] lg:min-h-0">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full p-0.5 border border-[#D6B478]/40 bg-[#14171E] shrink-0">
            <img
              src="/pwa-192x192.png"
              alt={hotelName}
              className="w-full h-full rounded-full object-cover"
            />
          </div>
          <span className="font-display text-xl font-bold tracking-tight text-[#F8F6F1] whitespace-nowrap truncate">
            {hotelName}
          </span>
        </div>

        <div className="w-full max-w-[304px] mx-auto my-2 sm:my-6 space-y-3.5 sm:space-y-4 view-enter">
          <div className="text-center space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[#F8F6F1] tracking-tight">
              Code PIN
            </h2>
            <p className="text-[11px] font-medium text-[#9B9488] tracking-wide">
              Admin · Caissier
            </p>
          </div>

          <div className="bg-[#181C25] border border-white/10 rounded-2xl py-3.5 sm:py-4 px-3 flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-3 min-h-[20px]" aria-label="Chiffres saisis">
              {Array.from({ length: Math.max(5, pin.length) }).map((_, idx) => (
                <span
                  key={idx}
                  className={`w-3.5 h-3.5 rounded-full border-2 transition-all duration-150 ${
                    idx < pin.length
                      ? 'bg-[#E3C58E] border-[#E3C58E] scale-110'
                      : 'bg-transparent border-white/25'
                  }`}
                />
              ))}
            </div>
            <p className="text-xs min-h-[16px] text-[#FCA5A5] font-medium">
              {error || ''}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => pushDigit(d)}
                className="h-[58px] sm:h-[60px] rounded-2xl bg-[#181C25] border border-white/10 text-2xl font-mono font-semibold text-[#F8F6F1] hover:bg-[#212734] active:bg-[#2A3142] hover:border-[#D6B478]/40 active:scale-[0.94] transition-transform duration-100 tabular-nums"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={clearPin}
              className="h-[58px] sm:h-[60px] rounded-2xl bg-white/[0.04] border border-white/10 text-xs font-medium text-[#B8AEA0] hover:text-[#F8F6F1] hover:bg-white/10 active:scale-[0.94] transition-transform duration-100"
            >
              Effacer
            </button>
            <button
              type="button"
              onClick={() => pushDigit('0')}
              className="h-[58px] sm:h-[60px] rounded-2xl bg-[#181C25] border border-white/10 text-2xl font-mono font-semibold text-[#F8F6F1] hover:bg-[#212734] active:bg-[#2A3142] hover:border-[#D6B478]/40 active:scale-[0.94] transition-transform duration-100 tabular-nums"
            >
              0
            </button>
            <button
              type="button"
              onClick={popDigit}
              aria-label="Effacer le dernier chiffre"
              className="h-[58px] sm:h-[60px] rounded-2xl bg-white/[0.04] border border-white/10 text-[#B8AEA0] hover:text-[#F8F6F1] hover:bg-white/10 flex items-center justify-center active:scale-[0.94] transition-transform duration-100"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={submitPin}
            disabled={checking || pin.length < 4}
            className="w-full h-12 rounded-2xl bg-[#E3C58E] text-[#0B0D11] text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#ECD3A3] disabled:opacity-40 disabled:pointer-events-none active:scale-[0.97] transition-transform duration-100"
          >
            <Lock className="w-4 h-4" />
            <span>{checking ? 'Vérification…' : 'Valider'}</span>
          </button>
        </div>

        <p className="text-xs text-[#9B9488] text-center lg:text-left">
          © {new Date().getFullYear()} {hotelName}
        </p>
      </div>
    </div>
  );
}
