import { useState } from 'react';
import { CheckCircle2, Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';

const DISMISS_KEY = 'lecrin_install_banner_dismissed_v1';

function IOSInstallGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#111827]/55 backdrop-blur-xs p-0 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-white border border-[#E5E7EB] rounded-t-3xl sm:rounded-2xl shadow-2xl p-6 pb-safe space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-bold text-[#111827]">
              Installer sur iPhone / iPad
            </h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Plein écran fixe, sans barre Safari, comme une vraie application.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F3F4F6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-3 text-sm text-[#1F2937]">
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-[#EFF6FF] text-[#2563EB] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              1
            </span>
            <span className="leading-snug">
              Appuyez sur le bouton{' '}
              <strong className="inline-flex items-center gap-1 font-semibold">
                <Share className="w-3.5 h-3.5 text-[#2563EB]" /> Partager
              </strong>{' '}
              en bas de Safari.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-[#EFF6FF] text-[#2563EB] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <span className="leading-snug">
              Faites défiler puis choisissez{' '}
              <strong className="inline-flex items-center gap-1 font-semibold">
                <PlusSquare className="w-3.5 h-3.5 text-[#2563EB]" /> Sur l’écran d’accueil
              </strong>
              .
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-[#EFF6FF] text-[#2563EB] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <span className="leading-snug">
              Appuyez sur <strong>Ajouter</strong> en haut à droite. L’icône apparaîtra sur votre téléphone.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] transition-colors"
        >
          Compris
        </button>
      </div>
    </div>
  );
}

/** Slim dismissible banner on mobile/tablet browsers when not yet installed */
export function InstallAppMobileBar() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (isInstalled || dismissed || (!isInstallable && !isIOS)) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <>
      <div className="mb-3 lg:hidden bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <Smartphone className="w-4 h-4 text-[#2563EB] shrink-0" />
          <p className="text-xs font-medium text-[#1E3A8A] leading-tight truncate">
            {isIOS ? 'Installer en vraie app iPhone' : 'Installer l’application'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (isInstallable) {
                void install();
              } else {
                setShowIOSGuide(true);
              }
            }}
            className="h-8 px-3 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] whitespace-nowrap inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isIOS && !isInstallable ? 'Voir' : 'Installer'}</span>
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#1E40AF] hover:bg-[#DBEAFE]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <IOSInstallGuideModal open={showIOSGuide} onClose={() => setShowIOSGuide(false)} />
    </>
  );
}

/** Dedicated card inside Réglages to install on iPhone, Android or desktop */
export function InstallAppSettingsCard() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <>
      <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#111827] inline-flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-[#2563EB] shrink-0" />
              <span>Installer sur téléphone & ordinateur</span>
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5 leading-relaxed">
              {isInstalled
                ? 'Application installée en mode plein écran fixe sur cet appareil.'
                : 'Ajoutez L’Écrin sur votre écran d’accueil pour une ouverture plein écran fixe sans barre de navigateur (iPhone, Android, PC/Mac).'}
            </p>
          </div>

          {isInstalled ? (
            <span className="h-9 px-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap">
              <CheckCircle2 className="w-4 h-4" />
              <span>Installée</span>
            </span>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="h-9 px-4 rounded-xl bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Installer maintenant</span>
            </button>
          ) : isIOS ? (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="h-9 px-4 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Share className="w-3.5 h-3.5" />
              <span>Guide iPhone / iPad</span>
            </button>
          ) : (
            <span className="text-[11px] font-medium text-[#6B7280] bg-[#F3F4F6] px-3 py-1.5 rounded-lg">
              Menu du navigateur → Installer l’app
            </span>
          )}
        </div>
      </section>

      <IOSInstallGuideModal open={showIOSGuide} onClose={() => setShowIOSGuide(false)} />
    </>
  );
}

/** Subtle non-intrusive offline indicator pill */
export function OfflineBadge() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="mb-3 bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-xl px-3.5 py-2 flex items-center gap-2 text-xs font-medium no-print">
      <WifiOff className="w-4 h-4 shrink-0 text-[#D97706]" />
      <span>Mode hors-ligne — Vos données locales restent actives et se synchroniseront dès le retour du réseau.</span>
    </div>
  );
}
