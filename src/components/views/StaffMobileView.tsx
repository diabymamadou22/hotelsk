import React, { useMemo, useState } from 'react';
import { CheckCircle2, Play, Plus, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  StaffTaskType,
  TaskPriority,
  TaskStatus,
} from '../../types';
import { EmptyState, Modal, PWAInstallButton, SectionHeader } from '../ui/Shared';

export function StaffMobileView() {
  const {
    staffTasks,
    rooms,
    isOnline,
    hasPendingWrites,
    profile,
    createStaffTask,
    updateStaffTaskStatus,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [roomId, setRoomId] = useState('');
  const [taskType, setTaskType] = useState<StaffTaskType>('menage_express');
  const [priority, setPriority] = useState<TaskPriority>('haute');
  const [assignedToName, setAssignedToName] = useState('');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(
    () => (statusFilter === 'all' ? staffTasks : staffTasks.filter((t) => t.status === statusFilter)),
    [staffTasks, statusFilter]
  );

  const openCount = staffTasks.filter((t) => t.status === 'a_faire').length;
  const inProgressCount = staffTasks.filter((t) => t.status === 'en_cours').length;
  const doneCount = staffTasks.filter((t) => t.status === 'terminee').length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const room = rooms.find((r) => r.id === (roomId || rooms[0]?.id));
    if (!room) return;
    await createStaffTask({
      roomId: room.id,
      roomNumber: room.number,
      taskType,
      priority,
      assignedToName: assignedToName.trim() || profile?.displayName || undefined,
      notes: notes.trim() || undefined,
    });
    setNotes('');
    setCreateOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Espace mobile personnel"
        subtitle="Optimisé iOS & Android · Ménage, maintenance, réassort et synchronisation hors-ligne"
        action={
          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => {
                setRoomId(rooms[0]?.id || '');
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle tâche</span>
            </button>
          </div>
        }
      />

      {/* Offline sync & summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#131317] border border-white/8">
          <p className="text-xs text-[#A6A095]">À faire</p>
          <p className="font-mono text-2xl tabular-nums text-[#D99B43] mt-1">{openCount}</p>
        </div>
        <div className="p-4 rounded-2xl bg-[#131317] border border-white/8">
          <p className="text-xs text-[#A6A095]">En cours</p>
          <p className="font-mono text-2xl tabular-nums text-[#E4C585] mt-1">{inProgressCount}</p>
        </div>
        <div className="p-4 rounded-2xl bg-[#131317] border border-white/8">
          <p className="text-xs text-[#A6A095]">Terminées</p>
          <p className="font-mono text-2xl tabular-nums text-[#3FA678] mt-1">{doneCount}</p>
        </div>
        <div className="p-4 rounded-2xl bg-[#131317] border border-white/8 flex flex-col justify-between">
          <p className="text-xs text-[#A6A095] flex items-center gap-1.5">
            {isOnline ? <Wifi className="w-3.5 h-3.5 text-[#3FA678]" /> : <WifiOff className="w-3.5 h-3.5 text-[#D99B43]" />}
            <span>Réseau terrain</span>
          </p>
          <p className="text-xs text-[#F5F2EB] mt-1 font-medium">
            {!isOnline
              ? 'Hors-ligne (sync différée)'
              : hasPendingWrites
              ? 'Envoi en cours…'
              : 'Connecté & synchronisé'}
          </p>
        </div>
      </div>

      {/* Filter segmented bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit">
        {([
          { id: 'all', label: 'Toutes' },
          { id: 'a_faire', label: 'À faire' },
          { id: 'en_cours', label: 'En cours' },
          { id: 'terminee', label: 'Terminées' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-4 py-2 min-h-[40px] rounded-lg text-xs font-medium whitespace-nowrap ${
              statusFilter === tab.id ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Touch-friendly task cards */}
      {filtered.length === 0 ? (
        <EmptyState
          title="Aucune tâche dans cette liste"
          description="Toutes les chambres sont prêtes. Les départs clients créent automatiquement des tâches de ménage express."
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((task) => {
            const priorityColor =
              task.priority === 'urgente'
                ? 'text-[#C85A53]'
                : task.priority === 'haute'
                ? 'text-[#D99B43]'
                : 'text-[#A6A095]';
            return (
              <div
                key={task.id}
                className="bg-[#131317] border border-white/8 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#A6A095]">
                      {TASK_TYPE_LABELS[task.taskType]} ·{' '}
                      <span className={priorityColor}>Priorité {task.priority}</span>
                    </p>
                    <h3 className="font-display text-2xl text-[#F5F2EB] mt-1">
                      Chambre {task.roomNumber}
                    </h3>
                    {task.assignedToName && (
                      <p className="text-xs text-[#A6A095] mt-1">Agent : {task.assignedToName}</p>
                    )}
                    {task.notes && (
                      <p className="text-xs text-[#F5F2EB]/80 mt-2 leading-relaxed">{task.notes}</p>
                    )}
                  </div>
                  <span className="text-xs font-medium text-[#E4C585] whitespace-nowrap">
                    {TASK_STATUS_LABELS[task.status]}
                  </span>
                </div>

                {/* Large >=44px mobile touch buttons */}
                <div className="flex items-center gap-2 pt-3 border-t border-white/8">
                  {task.status === 'a_faire' && (
                    <button
                      type="button"
                      onClick={() => updateStaffTaskStatus(task, 'en_cours')}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#D4AF6A]/45 text-xs font-medium text-[#E4C585] hover:bg-[#D4AF6A]/10"
                    >
                      <Play className="w-4 h-4" />
                      <span>Démarrer</span>
                    </button>
                  )}
                  {task.status !== 'terminee' && (
                    <button
                      type="button"
                      onClick={() => updateStaffTaskStatus(task, 'terminee')}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585]"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Marquer prête</span>
                    </button>
                  )}
                  {task.status === 'terminee' && (
                    <span className="text-xs text-[#3FA678] flex items-center gap-1.5 py-2">
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Chambre libérée &amp; synchronisée</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Nouvelle tâche terrain" maxWidth="max-w-md">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs text-[#A6A095] mb-1">Chambre</label>
            <select
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
            >
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  Chambre {r.number} — {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Type</label>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as StaffTaskType)}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              >
                {(Object.keys(TASK_TYPE_LABELS) as StaffTaskType[]).map((k) => (
                  <option key={k} value={k}>
                    {TASK_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Priorité</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              >
                <option value="normale">Normale</option>
                <option value="haute">Haute</option>
                <option value="urgente">Urgente</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1">Assignée à</label>
            <input
              value={assignedToName}
              onChange={(e) => setAssignedToName(e.target.value)}
              placeholder={profile?.displayName || 'Nom de l’agent'}
              className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1">Instructions</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="w-full p-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
            />
          </div>
          <button type="submit" className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]">
            Envoyer sur mobile
          </button>
        </form>
      </Modal>
    </div>
  );
}
