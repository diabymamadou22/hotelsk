import React, { useState } from 'react';
import { Bell, Check, Send } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDateTime } from '../../lib/format';
import { NotificationChannel } from '../../types';
import { SectionHeader } from '../ui/Shared';

export function NotificationsView() {
  const {
    notifications,
    settings,
    isManager,
    pushPermission,
    requestPushPermission,
    updateSettings,
    sendAppNotification,
    markNotificationRead,
  } = useApp();

  const [channel, setChannel] = useState<NotificationChannel>('push_client');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendAppNotification({
      channel,
      trigger: 'manuel',
      recipientName: recipientName.trim() || undefined,
      recipientPhone: recipientPhone.trim() || undefined,
      title: title.trim(),
      body: body.trim(),
    });
    setRecipientName('');
    setRecipientPhone('');
    setTitle('');
    setBody('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Notifications push clients"
        subtitle="Rappels automatisés de fin de séjour, confirmations, crédits fidélité et alertes équipe"
        action={
          pushPermission !== 'granted' ? (
            <button
              type="button"
              onClick={requestPushPermission}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Activer le push appareil</span>
            </button>
          ) : (
            <span className="text-xs text-[#3FA678]">Push navigateur actif</span>
          )
        }
      />

      {/* Automated rules */}
      <div className="bg-[#131317] border border-white/8 rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-2xl text-[#F5F2EB]">Déclencheurs automatiques</h2>
        <div className="grid sm:grid-cols-3 gap-4 text-sm">
          {([
            {
              key: 'autoPushCheckIn' as const,
              title: 'Confirmation d’arrivée',
              desc: 'Message envoyé dès l’ouverture d’un séjour ou d’une réservation.',
            },
            {
              key: 'autoPushReminder' as const,
              title: 'Rappel 15 min avant fin',
              desc: 'Alerte préventive permettant au client de prolonger son passage.',
            },
            {
              key: 'autoPushCheckOut' as const,
              title: 'Remerciement & points',
              desc: 'Notification avec numéro FNE et solde de points fidélité crédités.',
            },
          ]).map((rule) => {
            const enabled = !!settings[rule.key];
            return (
              <div
                key={rule.key}
                className="p-4 rounded-xl bg-[#0B0B0D] border border-white/8 flex flex-col justify-between gap-4"
              >
                <div>
                  <p className="font-medium text-[#F5F2EB]">{rule.title}</p>
                  <p className="text-xs text-[#A6A095] mt-1 leading-relaxed">{rule.desc}</p>
                </div>
                <button
                  type="button"
                  disabled={!isManager}
                  onClick={() => updateSettings({ [rule.key]: !enabled })}
                  className={`self-start px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                    enabled
                      ? 'border-[#3FA678]/45 text-[#3FA678] bg-[#3FA678]/10'
                      : 'border-white/12 text-[#A6A095]'
                  } disabled:opacity-60`}
                >
                  {enabled ? 'Activé' : 'Désactivé'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="lg:col-span-5 bg-[#131317] border border-white/8 rounded-2xl p-6 space-y-4"
        >
          <h2 className="font-display text-2xl text-[#F5F2EB]">Envoyer une notification</h2>
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0B0D] rounded-lg border border-white/8">
            <button
              type="button"
              onClick={() => setChannel('push_client')}
              className={`py-2 text-xs rounded-md ${
                channel === 'push_client' ? 'bg-[#D4AF6A] text-[#0B0B0D] font-semibold' : 'text-[#A6A095]'
              }`}
            >
              Push client
            </button>
            <button
              type="button"
              onClick={() => setChannel('alerte_interne')}
              className={`py-2 text-xs rounded-md ${
                channel === 'alerte_interne' ? 'bg-[#D4AF6A] text-[#0B0B0D] font-semibold' : 'text-[#A6A095]'
              }`}
            >
              Alerte équipe
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="Destinataire"
              className="h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs text-[#F5F2EB]"
            />
            <input
              type="tel"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              placeholder="Téléphone"
              className="h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs text-[#F5F2EB]"
            />
          </div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="Objet du message"
            maxLength={160}
            className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
            rows={3}
            placeholder="Contenu de la notification…"
            maxLength={600}
            className="w-full p-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
          />
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]"
          >
            <Send className="w-4 h-4" />
            <span>Envoyer maintenant</span>
          </button>
        </form>

        {/* History */}
        <div className="lg:col-span-7 bg-[#131317] border border-white/8 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/8">
            <h2 className="font-display text-2xl text-[#F5F2EB]">Historique des envois</h2>
          </div>
          <div className="divide-y divide-white/6">
            {notifications.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#A6A095]">Aucune notification enregistrée.</p>
            ) : (
              notifications.map((n) => (
                <div key={n.id} className="px-6 py-4 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className={`text-sm font-medium ${n.status === 'lue' ? 'text-[#A6A095]' : 'text-[#F5F2EB]'}`}>
                      {n.title}
                    </p>
                    <p className="text-xs text-[#A6A095] mt-1 leading-relaxed">{n.body}</p>
                    <p className="text-[11px] text-[#A6A095]/75 mt-1.5">
                      {n.channel === 'push_client' ? 'Push client' : 'Interne'} · {n.recipientName || 'Tous'} ·{' '}
                      {n.status}
                    </p>
                  </div>
                  {n.status !== 'lue' && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(n)}
                      className="p-2 text-[#A6A095] hover:text-[#3FA678] shrink-0"
                      title="Marquer comme lue"
                      aria-label="Marquer comme lue"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
