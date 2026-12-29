import { useEffect, useId, useRef, useState } from 'react';
import { Volume2, X, RotateCcw, Sparkles } from 'lucide-react';
import type { NeuralVoiceId, SpeechSpeed, UserSettings } from '../types';
import {
  getSpanishVoices,
  isSpeechSupported,
  playSfx,
  speakTextDetailed,
  unlockAudio,
  type VoiceOption,
} from '../lib/audio';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onResetProgress: () => void;
}

const VOICE_PROFILES: Array<{
  id: NeuralVoiceId;
  title: string;
  subtitle: string;
  badge: string;
}> = [
  {
    id: 'salome',
    title: 'Salomé',
    subtitle: 'Español Colombia · Voz natural',
    badge: '🇨🇴',
  },
  {
    id: 'gonzalo',
    title: 'Gonzalo',
    subtitle: 'Español Colombia · Voz natural',
    badge: '🇨🇴',
  },
  {
    id: 'browser',
    title: 'Sistema',
    subtitle: 'Voz del navegador',
    badge: '💻',
  },
];

const SPEED_OPTIONS: Array<{ value: SpeechSpeed; label: string; emoji: string }> = [
  { value: 'slow', label: 'Lento', emoji: '🐢' },
  { value: 'normal', label: 'Normal', emoji: '🚶' },
  { value: 'fast', label: 'Rápido', emoji: '🚀' },
];

export function SettingsDialog({
  open,
  onClose,
  settings,
  onUpdateSettings,
  onResetProgress,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const voiceSelectId = useId();
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [voiceTestStatus, setVoiceTestStatus] = useState<string>('');

  const speechAvailable = isSpeechSupported();

  // Sync native <dialog> open/close via showModal()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setConfirmReset(false);
      setVoiceTestStatus('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback for browsers without native closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => dialog.removeEventListener('close', handleClose);
    }

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [onClose]);

  // Load fallback browser Spanish voices reactively
  useEffect(() => {
    if (!speechAvailable) return;
    const refresh = () => setVoices(getSpanishVoices());
    refresh();
    window.speechSynthesis.addEventListener('voiceschanged', refresh);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', refresh);
  }, [speechAvailable]);

  const handleTestVoice = async (overrideProfile?: NeuralVoiceId) => {
    const activeProfile = overrideProfile ?? settings.voiceProfile;
    unlockAudio();
    playSfx('pop', settings.sfxEnabled);
    setVoiceTestStatus('Reproduciendo prueba de voz...');
    const res = await speakTextDetailed('¡Hola! 3 por 4... 12. ¡Lo estás haciendo genial!', {
      enabled: true,
      speed: settings.speed,
      voiceProfile: activeProfile,
      voiceURI: settings.selectedVoiceURI,
      clipId: 'preview',
    });

    if (res.spoken && res.elapsedMs >= 450) {
      setVoiceTestStatus(
        `Voz reproducida correctamente (${res.voiceName ?? 'Español Colombia'}).`
      );
    } else if (res.spoken && res.elapsedMs < 450) {
      setVoiceTestStatus(
        `Este visor integrado silencia la voz (${res.elapsedMs} ms). Ábrelo en Chrome o Safari para escucharla.`
      );
    } else {
      setVoiceTestStatus(
        `No se pudo reproducir la voz (${res.error ?? 'error'}). Prueba en Chrome o Safari.`
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="w-[min(92vw,500px)] rounded-3xl border-2 border-indigo-100 bg-white p-0 text-slate-800 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-100 bg-indigo-50/70 px-6 py-4">
        <h1 id={titleId} className="font-display text-2xl font-bold text-indigo-950">
          Ajustes de Math-X
        </h1>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Cerrar ajustes"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-2xl bg-white text-slate-600 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50 hover:text-slate-900"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-5 overflow-y-auto px-6 py-5">
        {/* Voice Toggle */}
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4">
          <div>
            <p className="font-bold text-slate-800">Voz en Español Colombia</p>
            <p className="text-sm text-slate-500">
              Lee las tablas con voz natural y te anima al avanzar
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.voiceEnabled}
            onClick={() => {
              playSfx('pop', settings.sfxEnabled);
              onUpdateSettings({ voiceEnabled: !settings.voiceEnabled });
            }}
            className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              settings.voiceEnabled ? 'bg-indigo-600' : 'bg-slate-300'
            }`}
          >
            <span className="visually-hidden">Activar o desactivar voz</span>
            <span
              className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${
                settings.voiceEnabled ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Neural Colombian Voice Picker */}
        <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-slate-700">Elegir voz</p>
            <button
              type="button"
              onClick={() => void handleTestVoice()}
              className="btn-tactile inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-[0_3px_0_#3730a3] hover:bg-indigo-500"
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              Probar voz
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {VOICE_PROFILES.map((profile) => {
              const active = settings.voiceProfile === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    onUpdateSettings({ voiceProfile: profile.id });
                    void handleTestVoice(profile.id);
                  }}
                  className={`btn-tactile flex flex-col items-center rounded-2xl border-2 p-2.5 text-center transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-600 text-white shadow-[0_3px_0_#3730a3]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-200'
                  }`}
                >
                  <span className="text-lg leading-none" aria-hidden="true">
                    {profile.badge}
                  </span>
                  <span className="mt-1 text-sm font-extrabold leading-tight">
                    {profile.title}
                  </span>
                  <span
                    className={`mt-0.5 text-[11px] leading-tight ${
                      active ? 'text-indigo-100' : 'text-slate-500'
                    }`}
                  >
                    {profile.id === 'browser' ? 'Navegador' : 'Colombia'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Optional browser voice dropdown when 'browser' is selected */}
          {settings.voiceProfile === 'browser' && speechAvailable && (
            <div className="pt-1">
              <label htmlFor={voiceSelectId} className="mb-1 block text-xs font-bold text-slate-600">
                Voz instalada en este dispositivo
              </label>
              <select
                id={voiceSelectId}
                value={settings.selectedVoiceURI}
                onChange={(e) => onUpdateSettings({ selectedVoiceURI: e.target.value })}
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">Automática (prioridad Español Colombia)</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          )}

          {voiceTestStatus && (
            <p className="text-xs font-semibold text-indigo-700" aria-live="polite">
              {voiceTestStatus}
            </p>
          )}
        </div>

        {/* Speed */}
        <div className="space-y-2 rounded-2xl bg-slate-50 p-4">
          <p className="text-sm font-bold text-slate-700">Velocidad de repetición</p>
          <div className="grid grid-cols-3 gap-2">
            {SPEED_OPTIONS.map((opt) => {
              const active = settings.speed === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    playSfx('pop', settings.sfxEnabled);
                    onUpdateSettings({ speed: opt.value });
                  }}
                  className={`btn-tactile flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 text-sm font-bold transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-600 text-white shadow-[0_3px_0_#3730a3]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-200'
                  }`}
                >
                  <span aria-hidden="true">{opt.emoji}</span>
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* SFX Toggle */}
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4">
          <div>
            <p className="font-bold text-slate-800">Efectos de sonido</p>
            <p className="text-sm text-slate-500">Sonidos alegres en aciertos y botones</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.sfxEnabled}
            onClick={() => {
              const next = !settings.sfxEnabled;
              onUpdateSettings({ sfxEnabled: next });
              if (next) playSfx('correct', true);
            }}
            className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              settings.sfxEnabled ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
          >
            <span className="visually-hidden">Activar o desactivar efectos de sonido</span>
            <span
              className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${
                settings.sfxEnabled ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Extended Tables 11 & 12 */}
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />
            <div>
              <p className="font-bold text-slate-800">Incluir tablas del 11 y 12</p>
              <p className="text-sm text-slate-500">Reto extra en Aprender y ¿Cuánto sé?</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.includeExtendedTables}
            onClick={() => {
              playSfx('pop', settings.sfxEnabled);
              onUpdateSettings({ includeExtendedTables: !settings.includeExtendedTables });
            }}
            className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              settings.includeExtendedTables ? 'bg-amber-500' : 'bg-slate-300'
            }`}
          >
            <span className="visually-hidden">Incluir tablas del 11 y 12</span>
            <span
              className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${
                settings.includeExtendedTables ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Reset progress */}
        <div className="rounded-2xl border border-rose-100 bg-rose-50/60 p-4">
          {!confirmReset ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-rose-900">Reiniciar estrellas y progreso</p>
                <p className="text-xs text-rose-700/80">Borra el avance guardado en este dispositivo</p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reiniciar
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-bold text-rose-900">
                ¿Seguro que quieres borrar todas tus estrellas?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetProgress();
                    setConfirmReset(false);
                    dialogRef.current?.close();
                  }}
                  className="min-h-10 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  Sí, borrar todo
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
