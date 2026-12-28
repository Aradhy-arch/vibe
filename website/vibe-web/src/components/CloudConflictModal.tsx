import React, { useEffect, useState } from 'react';
import { Cloud, GitMerge, Loader2, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

export const CloudConflictModal: React.FC = () => {
  const {
    cloudConflict,
    isSyncing,
    resolveCloudConflictMerge,
    resolveCloudConflictUseCloud,
    cancelCloudConflict,
  } = usePlayer();

  const [step, setStep] = useState<'choice' | 'name_picker' | 'confirm_replace'>('choice');
  const [selectedName, setSelectedName] = useState('');

  const localName = (cloudConflict?.local.display_name || '').trim();
  const cloudName = (cloudConflict?.cloud.display_name || '').trim();
  const namesDiffer =
    Boolean(localName) &&
    Boolean(cloudName) &&
    localName.toLowerCase() !== cloudName.toLowerCase();

  useEffect(() => {
    if (cloudConflict) {
      setStep('choice');
      setSelectedName(localName || cloudName || '');
    }
  }, [cloudConflict, localName, cloudName]);

  if (!cloudConflict) return null;

  const handleMerge = async () => {
    if (namesDiffer && step === 'choice') {
      setStep('name_picker');
      return;
    }
    const finalName = namesDiffer ? selectedName : localName || cloudName;
    await resolveCloudConflictMerge(finalName);
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => !isSyncing && void cancelCloudConflict()}
      role="dialog"
      aria-modal="true"
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cloud size={18} className="accent-icon" />
            <h3>Account Data Found</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            disabled={isSyncing}
            onClick={() => void cancelCloudConflict()}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {step === 'choice' && (
          <>
            <p className="settings-hint" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
              Both this browser ({cloudConflict.local.playlists.length} playlists,{' '}
              {cloudConflict.local.liked_tracks.length} likes) and your cloud backup (
              {cloudConflict.cloud.playlists.length} playlists,{' '}
              {cloudConflict.cloud.liked_tracks.length} likes) have saved data.
            </p>

            <button
              type="button"
              className="btn-primary"
              disabled={isSyncing}
              onClick={() => void handleMerge()}
            >
              {isSyncing ? <Loader2 size={16} className="spin" /> : <GitMerge size={16} />}
              <span>Merge Profiles</span>
            </button>

            <button
              type="button"
              className="btn-secondary"
              disabled={isSyncing}
              onClick={() => setStep('confirm_replace')}
            >
              Use Cloud Only
            </button>
          </>
        )}

        {step === 'name_picker' && (
          <>
            <p className="settings-hint" style={{ fontSize: 13.5 }}>
              Which display name would you like to keep after merging?
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              {[localName, cloudName].map((candidate) => (
                <button
                  key={candidate}
                  type="button"
                  className={`pill-toggle ${selectedName === candidate ? 'on' : ''}`}
                  style={{ flex: 1, padding: '10px 12px' }}
                  onClick={() => setSelectedName(candidate)}
                >
                  {candidate}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn-primary"
              disabled={isSyncing}
              onClick={() => void handleMerge()}
            >
              {isSyncing ? <Loader2 size={16} className="spin" /> : null}
              <span>Merge & Save</span>
            </button>
          </>
        )}

        {step === 'confirm_replace' && (
          <>
            <p className="settings-hint" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
              This will replace your local playlists, likes, and taste profile with your cloud
              backup.
            </p>
            <button
              type="button"
              className="btn-primary"
              style={{ background: 'var(--red)', color: 'var(--canvas)' }}
              disabled={isSyncing}
              onClick={() => void resolveCloudConflictUseCloud()}
            >
              {isSyncing ? <Loader2 size={16} className="spin" /> : null}
              <span>Replace Local with Cloud</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={isSyncing}
              onClick={() => setStep('choice')}
            >
              Back
            </button>
          </>
        )}
      </div>
    </div>
  );
};
