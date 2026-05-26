import { useState } from 'react';
import type { Profile } from '../utils/profile';
import { getProfile, mergeProfile, clearProfile } from '../utils/profile';

interface Props { onClose: () => void; }

export default function MemoryModal({ onClose }: Props) {
  const [profile, setProfile] = useState<Profile>(getProfile());
  const [editKey, setEditKey] = useState('');
  const [editVal, setEditVal] = useState('');

  const save = () => {
    if (editKey.trim()) {
      const updated = { ...profile, [editKey.trim()]: editVal.trim() };
      mergeProfile(updated);
      setProfile(updated);
      setEditKey('');
      setEditVal('');
    }
  };

  const remove = (key: string) => {
    const updated = { ...profile };
    delete updated[key];
    mergeProfile(updated);
    setProfile(updated);
  };

  const clearAll = () => {
    clearProfile();
    setProfile({});
  };

  const entries = Object.entries(profile);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md bg-[#1a1a1a] border border-slate-700 rounded-2xl p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">🧠 Mémoire</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white text-xl leading-none">×</button>
        </div>

        {entries.length === 0 ? (
          <p className="text-slate-400 text-sm text-center py-6">Aucune donnée mémorisée pour l'instant.</p>
        ) : (
          <div className="space-y-2 mb-4 max-h-60 overflow-y-auto scrollbar-thin">
            {entries.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between bg-slate-800/50 rounded-lg px-3 py-2 text-sm">
                <div>
                  <span className="text-green-400 font-medium">{k}</span>
                  <span className="text-slate-400 mx-2">→</span>
                  <span className="text-slate-200">{v}</span>
                </div>
                <button onClick={() => remove(k)} className="text-slate-500 hover:text-red-400 ml-2 text-xs">✕</button>
              </div>
            ))}
          </div>
        )}

        <div className="flex gap-2 mb-3">
          <input
            value={editKey} onChange={e => setEditKey(e.target.value)}
            placeholder="clé (ex: goal)"
            className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-green-500"
          />
          <input
            value={editVal} onChange={e => setEditVal(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && save()}
            placeholder="valeur"
            className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-green-500"
          />
          <button onClick={save} className="bg-green-600 hover:bg-green-500 text-white text-sm px-3 rounded-lg font-medium transition-colors">+</button>
        </div>

        {entries.length > 0 && (
          <button onClick={clearAll} className="w-full text-xs text-red-400 hover:text-red-300 py-1 transition-colors">
            Effacer toute la mémoire
          </button>
        )}
      </div>
    </div>
  );
}
