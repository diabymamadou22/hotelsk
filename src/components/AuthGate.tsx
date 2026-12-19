import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Delete, Lock, ShieldCheck, Smartphone, WifiOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRAND_IMAGES } from '../lib/seedData';
import { LuxuryImage, PWAInstallButton } from './ui/Shared';

const MAX_PIN_LENGTH = 8;

export function AuthGate() {
  const { signIn, unlockWithPin, user, authError } = useApp();
  const [mode, setMode] = useState<'pin' | 'google'>('pin');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleDigit = useCallback(
    (digit: string) => {
      setPinError(null);
      setPin((prev) => (prev.length >= MAX_PIN_LENGTH ? prev : `${prev}${digit}`));
    },
    []
  );

  const handleBackspace = useCallback(() => {
    setPinError(null);
    setPin((prev) => prev.slice(0, -1));
  }, []);

  const handleClear = useCallback(() => {
    setPinError(null);
    setPin('');
  }, []);

  const handleSubmitPin = useCallback(async () => {
    if (pin.length < 4 || submitting) {
      if (pin.length < 4) setPinError('Saisissez votre code PIN (4 à 8 chiffres).');
      return;
    }
    setSubmitting(true);
    setPinError(null);
    const ok = await unlockWithPin(pin);
    setSubmitting(false);
    if (!ok) {
      setPinError('Code PIN incorrect. Veuillez réessayer.');
      setPin('');
    }
  }, [pin, submitting, unlockWithPin]);

  useEffect(() => {
    if (mode !== 'pin') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmitPin();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, handleDigit, handleBackspace, handleClear, handleSubmitPin]);

  const keypadDigits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="min-h-screen bg-[#0B0B0D] text-[#F5F2EB] grid lg:grid-cols-12 items-stretch">
      {/* Left luxury photography panel */}
      <div className="relative hidden lg:flex lg:col-span-7 overflow-hidden bg-[#131317]">
        <LuxuryImage
          src={BRAND_IMAGES.suiteObsidienne}
          alt="Suite Obsidienne nocturne de L'Écrin"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0D] via-[#0B0B0D]/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-12 max-w-2xl">
          <p className="text-xs tracking-[0.22em] text-[#D4AF6A] mb-3">
            Hôtellerie de passage · Abidjan
          </p>
          <h1 className="font-display text-5xl xl:text-6xl leading-[1.06] text-[#F5F2EB] mb-4">
            L’élégance discrète, pilotée en temps réel.
          </h1>
          <p className="text-sm text-[#F5F2EB]/75 leading-relaxed max-w-xl">
            Chambres horaires, galerie visuelle des suites, encaissements Mobile Money, facturation normalisée FNE (TVA 18 %) et mode hors-ligne pour toute votre équipe.
          </p>
        </div>
      </div>

      {/* Right clean authentication panel */}
      <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-12 bg-[#0B0B0D]">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <svg className="w-8 h-8 shrink-0" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <rect x="4" y="4" width="56" height="56" rx="14" stroke="#D4AF6A" strokeOpacity="0.4" strokeWidth="2" />
              <path d="M32 14L44 32L32 50L20 32L32 14Z" stroke="#D4AF6A" strokeWidth="2.5" strokeLinejoin="round" />
              <circle cx="32" cy="32" r="3.5" fill="#D4AF6A" />
            </svg>
            <span className="font-display text-3xl tracking-wide text-[#F5F2EB]">L’Écrin</span>
          </div>
          <PWAInstallButton compact />
        </div>

        <div className="my-8 max-w-sm w-full mx-auto lg:mx-0">
          <div className="lg:hidden mb-6 rounded-2xl overflow-hidden border border-white/10 aspect-[16/9]">
            <LuxuryImage
              src={BRAND_IMAGES.suiteObsidienne}
              alt="Suite signature L'Écrin"
              className="w-full h-full object-cover"
            />
          </div>

          <h2 className="font-display text-3xl sm:text-4xl text-[#F5F2EB] leading-tight mb-2">
            {user ? 'Espace verrouillé' : 'Accès à votre espace'}
          </h2>
          <p className="text-sm text-[#A6A095] leading-relaxed mb-6">
            {user
              ? 'Saisissez votre code PIN pour déverrouiller la session active.'
              : 'Déverrouillez rapidement avec votre code PIN ou connectez-vous avec Google.'}
          </p>

          {/* Segmented mode switcher */}
          {!user && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('pin');
                  setPinError(null);
                }}
                className={`py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'pin' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
                }`}
              >
                Code PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('google');
                  setPinError(null);
                }}
                className={`py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'google' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
                }`}
              >
                Compte Google
              </button>
            </div>
          )}

          {mode === 'pin' || user ? (
            <div className="space-y-5">
              {/* Masked PIN indicators */}
              <div className="bg-[#131317] border border-white/8 rounded-xl px-4 py-4 flex flex-col items-center gap-2">
                <div className="flex items-center justify-center gap-3 min-h-[24px]" aria-label={`Code PIN saisi : ${pin.length} chiffres`}>
                  {Array.from({ length: Math.max(5, pin.length) }).map((_, i) => (
                    <span
                      key={i}
                      className={`w-3 h-3 rounded-full border transition-all duration-150 ${
                        i < pin.length
                          ? 'bg-[#D4AF6A] border-[#D4AF6A] scale-110'
                          : 'bg-transparent border-white/25'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-[#A6A095] text-center">
                  {pinError ? (
                    <span className="text-[#C85A53]">{pinError}</span>
                  ) : (
                    'Accès par rôle : Direction · Réception · Ménage'
                  )}
                </p>
              </div>

              {/* Numeric keypad */}
              <div className="grid grid-cols-3 gap-2.5">
                {keypadDigits.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDigit(d)}
                    className="h-14 rounded-xl bg-[#131317] border border-white/8 text-[#F5F2EB] font-mono text-xl tabular-nums hover:border-[#D4AF6A]/45 hover:bg-[#1A1A20] active:scale-[0.97] transition-all"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleClear}
                  className="h-14 rounded-xl bg-[#131317] border border-white/8 text-xs font-medium text-[#A6A095] hover:text-[#F5F2EB] hover:border-white/20 active:scale-[0.97] transition-all"
                >
                  Effacer
                </button>
                <button
                  type="button"
                  onClick={() => handleDigit('0')}
                  className="h-14 rounded-xl bg-[#131317] border border-white/8 text-[#F5F2EB] font-mono text-xl tabular-nums hover:border-[#D4AF6A]/45 hover:bg-[#1A1A20] active:scale-[0.97] transition-all"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleBackspace}
                  className="h-14 rounded-xl bg-[#131317] border border-white/8 text-[#A6A095] hover:text-[#F5F2EB] hover:border-white/20 flex items-center justify-center active:scale-[0.97] transition-all"
                  aria-label="Supprimer le dernier chiffre"
                >
                  <Delete className="w-5 h-5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleSubmitPin}
                disabled={submitting || pin.length < 4}
                className="w-full min-h-[48px] px-6 py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#E4C585] disabled:opacity-45 disabled:pointer-events-none active:scale-[0.99] transition-all"
              >
                <Lock className="w-4 h-4" />
                <span>{submitting ? 'Vérification…' : 'Déverrouiller'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {authError && (
                <div className="p-3.5 rounded-lg border border-[#C85A53]/40 bg-[#C85A53]/10 text-xs text-[#F5F2EB]">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={signIn}
                className="w-full min-h-[48px] px-6 py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] font-semibold text-sm flex items-center justify-center gap-2.5 hover:bg-[#E4C585] active:scale-[0.99] transition-all"
              >
                <span>Continuer avec Google</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="pt-6 border-t border-white/8 space-y-3.5 text-xs text-[#A6A095]">
                <div className="flex items-start gap-3">
                  <WifiOff className="w-4 h-4 text-[#D4AF6A] shrink-0 mt-0.5" />
                  <p>Continuité hors-ligne grâce au cache local persistant Cloud Firestore.</p>
                </div>
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-[#D4AF6A] shrink-0 mt-0.5" />
                  <p>Facturation électronique structurée FNE (XOF / TVA 18 %) et contrôle d’accès par rôle.</p>
                </div>
                <div className="flex items-start gap-3">
                  <Smartphone className="w-4 h-4 text-[#D4AF6A] shrink-0 mt-0.5" />
                  <p>Application installable sur iOS et Android pour le personnel d’étage.</p>
                </div>
              </div>
            </div>
          )}
        </div>

        <p className="text-xs text-[#A6A095]/70">
          © {new Date().getFullYear()} L’Écrin Résidence &amp; Suites · Abidjan
        </p>
      </div>
    </div>
  );
}
