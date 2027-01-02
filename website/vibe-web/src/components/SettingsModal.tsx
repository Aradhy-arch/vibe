import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Cloud,
  Database,
  Heart,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { SeekStep } from '../types';
import { getActiveEvent } from '../utils/eventCycler';
import { VibeLogo } from './VibeLogo';

interface ConfirmDialogState {
  title: string;
  desc: string;
  confirmLabel: string;
  isDestructive?: boolean;
  onConfirm: () => void;
}

export const SettingsModal: React.FC = () => {
  const {
    isSettingsOpen,
    setSettingsOpen,
    newYearTheme,
    toggleNewYearTheme,
    seekStep,
    setSeekStep,
    smartAudioMatch,
    toggleSmartAudioMatch,
    clearRecentTracks,
    resetDismissedRecommendations,
    cloudUser,
    lastSyncedAt,
    isSyncing,
    cloudSyncStatus,
    signInWithGoogle,
    signOut,
    triggerCloudSync,
  } = usePlayer();

  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    if (!isSettingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDialog) setConfirmDialog(null);
        else setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSettingsOpen, confirmDialog, setSettingsOpen]);

  if (!isSettingsOpen) return null;

  const seekOptions: SeekStep[] = [5, 10, 15];
  const activeEvent = getActiveEvent();

  return (
    <div
      className="settings-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div className="settings-page">
        {/* Top Bar matching Android SettingsScreen */}
        <header className="settings-top-bar">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setSettingsOpen(false)}
            aria-label="Back"
          >
            <ArrowLeft size={22} />
          </button>
          <h2>Settings</h2>
          <div style={{ width: 34 }} />
        </header>

        <div className="settings-scroll custom-scrollbar">
          {/* APPEARANCE SECTION */}
          <div className="settings-section-head">
            <Sparkles size={18} className="accent-icon" />
            <span>Appearance</span>
          </div>

          <div className="setting-card">
            <div className="setting-main-row">
              <div className="setting-text-group">
                <div className="setting-label">{activeEvent.themeLabel}</div>
                <div className="setting-desc">{activeEvent.themeDesc}</div>
              </div>
              <button
                type="button"
                className={`vibe-switch ${newYearTheme ? 'on' : ''}`}
                onClick={toggleNewYearTheme}
                role="switch"
                aria-checked={newYearTheme}
                aria-label={activeEvent.themeLabel}
              >
                <span className="vibe-switch-thumb" />
              </button>
            </div>
          </div>

          {/* MUSIC & PLAYBACK SECTION */}
          <div className="settings-section-head">
            <Volume2 size={18} className="accent-icon" />
            <span>Music &amp; Playback</span>
          </div>

          <div className="setting-card">
            <div className="setting-label">Seek Step</div>
            <div className="setting-desc">
              Sets the jump duration for the quick-seek forward/backward pills in Now Playing.
            </div>
            <div className="seek-pill-row">
              {seekOptions.map((opt) => {
                const isSelected = seekStep === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    className={`seek-selector-pill ${isSelected ? 'active' : ''}`}
                    onClick={() => setSeekStep(opt)}
                  >
                    <span>±{opt}s</span>
                    {isSelected && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="setting-card">
            <div className="setting-main-row">
              <div className="setting-text-group">
                <div className="setting-label">Smart Audio Match</div>
                <div className="setting-desc">
                  Prioritizes pure official song audio tracks and studio recordings over music
                  videos and live covers.
                </div>
              </div>
              <button
                type="button"
                className={`vibe-switch ${smartAudioMatch ? 'on' : ''}`}
                onClick={toggleSmartAudioMatch}
                role="switch"
                aria-checked={smartAudioMatch}
                aria-label="Smart Audio Match"
              >
                <span className="vibe-switch-thumb" />
              </button>
            </div>
          </div>

          {/* STORAGE & HISTORY SECTION */}
          <div className="settings-section-head">
            <Database size={18} className="peach-icon" />
            <span>Storage &amp; History</span>
          </div>

          <div className="setting-card">
            <div className="setting-label">Recently Played History</div>
            <div className="setting-desc">
              Clear your local recent playback log and reset the Quick Resume strip on Home.
            </div>
            <button
              type="button"
              className="setting-action-btn danger"
              onClick={() =>
                setConfirmDialog({
                  title: 'Clear Recently Played?',
                  desc: 'This will wipe your listening history and clear the Quick Resume strip on the Home screen.',
                  confirmLabel: 'Clear History',
                  isDestructive: true,
                  onConfirm: clearRecentTracks,
                })
              }
            >
              <Trash2 size={16} />
              <span>Clear Recently Played Songs</span>
            </button>
          </div>

          <div className="setting-card">
            <div className="setting-label">Recommendations History</div>
            <div className="setting-desc">
              Clear your swipe-dismissed tracks database to bring all previously skipped songs back
              into rotation.
            </div>
            <button
              type="button"
              className="setting-action-btn peach"
              onClick={() =>
                setConfirmDialog({
                  title: 'Reset Dismissed Tracks?',
                  desc: 'This resets your swipe-dismissed history so previously skipped songs can return to rotation in Recommendations.',
                  confirmLabel: 'Reset Rotation',
                  isDestructive: false,
                  onConfirm: resetDismissedRecommendations,
                })
              }
            >
              <RotateCcw size={16} />
              <span>Reset Dismissed Recommendations</span>
            </button>
          </div>

          {/* CLOUD SAVE SECTION */}
          <div className="settings-section-head">
            <Cloud size={18} className="accent-icon" />
            <span>Cloud Save</span>
          </div>

          <div className="setting-card">
            <div className="setting-main-row" style={{ marginBottom: 4 }}>
              <div className="setting-label">
                {cloudUser ? 'Connected to Google' : 'Offline Local Mode'}
              </div>
              {cloudUser && (
                <span
                  className={`cloud-status-pill ${
                    cloudSyncStatus === 'synced' && !isSyncing ? 'synced' : ''
                  }`}
                >
                  {isSyncing || cloudSyncStatus === 'syncing'
                    ? 'Syncing...'
                    : cloudSyncStatus === 'error'
                      ? 'Sync paused'
                      : 'Cloud Save synced'}
                </span>
              )}
            </div>
            <div className="setting-desc">
              {cloudUser
                ? `${cloudUser.email ? `${cloudUser.email} • ` : ''}${
                    lastSyncedAt
                      ? `Last synced ${new Date(lastSyncedAt).toLocaleString()}`
                      : 'Ready to sync'
                  }`
                : 'Optional backup for playlists, likes & taste profile.'}
            </div>

            {cloudUser ? (
              <div className="cloud-actions-row">
                <button
                  type="button"
                  className="setting-action-btn accent"
                  disabled={isSyncing}
                  onClick={() => void triggerCloudSync('merge')}
                >
                  <RefreshCw size={15} className={isSyncing ? 'spin' : ''} />
                  <span>Sync Now</span>
                </button>
                <button
                  type="button"
                  className="setting-action-btn"
                  disabled={isSyncing}
                  onClick={() => void signOut()}
                >
                  <LogOut size={15} />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="setting-action-btn accent"
                onClick={() => void signInWithGoogle()}
              >
                <Cloud size={16} />
                <span>Sign in with Google</span>
              </button>
            )}
          </div>

          {/* PURITY & IDENTITY SECTION */}
          <div className="settings-section-head">
            <ShieldCheck size={18} style={{ color: 'var(--sapphire)' }} />
            <span>Purity &amp; Identity</span>
          </div>

          <div className="setting-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <VibeLogo size={28} />
              <div>
                <div className="settings-brand-title">vibe</div>
                <div className="setting-desc" style={{ marginTop: 0 }}>
                  Version 1.0.0
                </div>
              </div>
            </div>
            <div className="setting-desc" style={{ marginTop: 10 }}>
              Built strictly by the people, for the people. Zero ads, optional Cloud Save, zero
              telemetry, and 100% local-first.
            </div>
          </div>

          {/* CREATOR & CREDITS CARD */}
          <div className="setting-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span className="heart-badge">
                <Heart size={15} fill="currentColor" />
              </span>
              <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--tab-active-fg)' }}>
                Creator Credits
              </span>
            </div>
            <div style={{ fontSize: 14, color: 'var(--text)' }}>
              Made with ❤️ by <strong style={{ color: 'var(--peach)' }}>Aradhy</strong>
            </div>
            <div className="setting-desc" style={{ color: 'var(--muted)', marginTop: 6 }}>
              vibe • Pure listening without compromise, telemetry, or accounts.
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog matching Android SettingsScreen */}
      {confirmDialog && (
        <div className="modal-backdrop" onClick={() => setConfirmDialog(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div
                className={`confirm-icon-circle ${
                  confirmDialog.isDestructive ? 'danger' : 'peach'
                }`}
              >
                {confirmDialog.isDestructive ? (
                  <AlertTriangle size={22} />
                ) : (
                  <RotateCcw size={22} />
                )}
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setConfirmDialog(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <h3 style={{ margin: 0 }}>{confirmDialog.title}</h3>
            <p className="setting-desc" style={{ margin: 0 }}>
              {confirmDialog.desc}
            </p>
            <div className="cloud-actions-row">
              <button
                type="button"
                className="btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setConfirmDialog(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{
                  flex: 1,
                  background: confirmDialog.isDestructive ? 'var(--red)' : 'var(--peach)',
                  color: 'var(--canvas)',
                }}
                onClick={() => {
                  confirmDialog.onConfirm();
                  setConfirmDialog(null);
                }}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
