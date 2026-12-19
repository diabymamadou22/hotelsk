import React, { useState } from 'react';
import { BedDouble, Download, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useApp } from '../../context/AppContext';

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Erreur inattendue' };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Une erreur d’affichage ou de permission est survenue.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.operationType) {
          friendly = `Accès refusé lors de l’opération « ${parsed.operationType} » sur ${parsed.path || 'la base'}.`;
        }
      } catch {
        friendly = this.state.message;
      }
      return (
        <div className="min-h-screen bg-[#F6F7F9] text-[#111827] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center shadow-sm">
            <h2 className="font-display text-2xl font-semibold text-[#111827] mb-2">Incident détecté</h2>
            <p className="text-sm text-[#4B5563] leading-relaxed mb-6">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 bg-[#111827] text-white text-sm font-medium rounded-xl hover:bg-[#1F2937] transition-colors cursor-pointer"
            >
              Recharger l’application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function LuxuryImage({
  src,
  alt,
  className = '',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const { resolveImageUrl } = useApp();
  const resolved = resolveImageUrl(src);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!resolved || failedSrc === resolved) {
    return (
      <div
        className={`bg-gradient-to-br from-[#1A1A20] via-[#131317] to-[#0B0B0D] flex items-center justify-center text-[#D4AF6A]/45 ${className}`}
        aria-label={alt}
      >
        <BedDouble className="w-8 h-8" strokeWidth={1.25} />
      </div>
    );
  }

  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(resolved)}
      className={className}
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} max-h-[92vh] overflow-y-auto bg-[#131317] border border-white/10 rounded-t-3xl sm:rounded-2xl shadow-2xl`}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 px-6 py-5 bg-[#131317] border-b border-white/8">
          <div className="min-w-0">
            <h2 className="font-display text-2xl sm:text-3xl text-[#F5F2EB] leading-tight">{title}</h2>
            {subtitle && <p className="text-xs text-[#A6A095] mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#A6A095] hover:text-[#F5F2EB] hover:bg-white/5 transition-colors shrink-0"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#D4AF6A]/40 bg-[#D4AF6A]/10 text-[#E4C585] hover:bg-[#D4AF6A]/20 transition-colors whitespace-nowrap shrink-0 font-medium ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'w-full px-4 py-2.5 text-xs min-h-[44px]'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Installer l’app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#D4AF6A]/40 bg-[#D4AF6A]/10 text-[#E4C585] hover:bg-[#D4AF6A]/20 transition-colors whitespace-nowrap shrink-0 font-medium ${
            compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'w-full px-4 py-2.5 text-xs min-h-[44px]'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Installer sur iOS</span>
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Installer L’Écrin sur iPhone"
          subtitle="Accès rapide et mode hors-ligne depuis l’écran d’accueil"
          maxWidth="max-w-sm"
        >
          <ol className="space-y-3 text-sm text-[#F5F2EB]/90 leading-relaxed">
            <li>1. Appuyez sur l’icône <strong>Partager</strong> en bas de Safari.</li>
            <li>2. Faites défiler puis sélectionnez <strong>Sur l’écran d’accueil</strong>.</li>
            <li>3. Validez en appuyant sur <strong>Ajouter</strong>.</li>
          </ol>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            className="mt-6 w-full py-3 bg-[#D4AF6A] text-[#0B0B0D] rounded-lg text-sm font-semibold hover:bg-[#E4C585] transition-colors"
          >
            Compris
          </button>
        </Modal>
      </>
    );
  }

  return null;
}

export function ToastStack() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none no-print">
      {toasts.map((t) => {
        const borderTone =
          t.tone === 'success'
            ? 'border-[#3FA678]/40'
            : t.tone === 'warning'
            ? 'border-[#D99B43]/45'
            : t.tone === 'error'
            ? 'border-[#C85A53]/50'
            : 'border-[#D4AF6A]/40';
        return (
          <div
            key={t.id}
            className={`pointer-events-auto bg-[#1A1A20] border ${borderTone} rounded-xl px-4 py-3 shadow-2xl flex items-start justify-between gap-3`}
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#F5F2EB]">{t.title}</p>
              {t.description && <p className="text-xs text-[#A6A095] mt-0.5">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-[#A6A095] hover:text-[#F5F2EB] p-1 shrink-0"
              aria-label="Fermer la notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-[#131317] border border-white/8 rounded-2xl p-10 text-center">
      <h3 className="font-display text-2xl text-[#F5F2EB] mb-2">{title}</h3>
      <p className="text-sm text-[#A6A095] max-w-md mx-auto leading-relaxed mb-6">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-6 py-2.5 bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold rounded-lg hover:bg-[#E4C585] transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/8 mb-6">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl text-[#F5F2EB] tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-[#A6A095] mt-1">{subtitle}</p>}
      </div>
      {action && <div className="flex items-center gap-3 shrink-0">{action}</div>}
    </div>
  );
}
