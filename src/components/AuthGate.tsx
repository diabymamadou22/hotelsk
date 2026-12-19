import { ArrowRight, ShieldCheck, Smartphone, WifiOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRAND_IMAGES } from '../lib/seedData';
import { LuxuryImage, PWAInstallButton } from './ui/Shared';

export function AuthGate() {
  const { signIn, authError } = useApp();

  return (
    <div className="min-h-screen bg-[#0B0B0D] text-[#F5F2EB] grid lg:grid-cols-12 items-stretch">
      {/* Left luxury photography panel */}
      <div className="relative hidden lg:flex lg:col-span-7 overflow-hidden bg-[#131317]">
        <LuxuryImage
          src={BRAND_IMAGES.lobby}
          alt="Réception nocturne de L'Écrin"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0D] via-[#0B0B0D]/35 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-12 max-w-2xl">
          <p className="text-xs tracking-[0.22em] text-[#D4AF6A] uppercase mb-3">
            Hôtellerie de passage · Abidjan
          </p>
          <h1 className="font-display text-5xl xl:text-6xl leading-[1.06] text-[#F5F2EB] mb-4">
            L’élégance discrète, pilotée en temps réel.
          </h1>
          <p className="text-sm text-[#F5F2EB]/75 leading-relaxed max-w-xl">
            Chambres horaires, encaissements Orange Money, Wave & MTN MoMo, facturation normalisée FNE (TVA 18 %), stocks multi-entrepôts et synchronisation hors-ligne pour toute votre équipe.
          </p>
        </div>
      </div>

      {/* Right clean authentication panel */}
      <div className="lg:col-span-5 flex flex-col justify-between p-8 sm:p-12 lg:p-14 bg-[#0B0B0D]">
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

        <div className="my-12 max-w-sm">
          <div className="lg:hidden mb-8 rounded-2xl overflow-hidden border border-white/10 aspect-[16/9]">
            <LuxuryImage
              src={BRAND_IMAGES.suiteRoyale}
              alt="Suite signature L'Écrin"
              className="w-full h-full object-cover"
            />
          </div>

          <h2 className="font-display text-4xl text-[#F5F2EB] leading-tight mb-3">
            Accès à votre espace de gestion
          </h2>
          <p className="text-sm text-[#A6A095] leading-relaxed mb-8">
            Connectez-vous avec votre compte Google professionnel pour accéder à la réception, aux rapports financiers FCFA ou à l’interface mobile du personnel.
          </p>

          {authError && (
            <div className="mb-5 p-3.5 rounded-lg border border-[#C85A53]/40 bg-[#C85A53]/10 text-xs text-[#F5F2EB]">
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

          <div className="mt-10 pt-8 border-t border-white/8 space-y-4 text-xs text-[#A6A095]">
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

        <p className="text-xs text-[#A6A095]/70">
          © {new Date().getFullYear()} L’Écrin Résidence &amp; Suites · Abidjan
        </p>
      </div>
    </div>
  );
}
