import { FormEvent, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import {
  getPinLockoutRemainingSeconds,
  recordFailedPinAttempt,
  StoredPinConfig,
  verifyPinLock,
} from '../utils/pinLock';

interface PinLockScreenProps {
  config: StoredPinConfig;
  onUnlock: () => void;
  onResetAndSignOut: () => void;
}

export function PinLockScreen({
  config,
  onUnlock,
  onResetAndSignOut,
}: PinLockScreenProps) {
  const [localConfig, setLocalConfig] = useState<StoredPinConfig>(config);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(() =>
    getPinLockoutRemainingSeconds(config),
  );

  useEffect(() => {
    setLocalConfig(config);
    setCooldownSec(getPinLockoutRemainingSeconds(config));
  }, [config]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      const rem = getPinLockoutRemainingSeconds(localConfig);
      setCooldownSec(rem);
      if (rem <= 0) {
        setError('');
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [cooldownSec, localConfig]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (cooldownSec > 0 || checking) return;
    setError('');
    setChecking(true);
    try {
      const ok = await verifyPinLock(pin, localConfig);
      if (ok) {
        setPin('');
        onUnlock();
      } else {
        const updated = recordFailedPinAttempt(localConfig);
        setLocalConfig(updated);
        const rem = getPinLockoutRemainingSeconds(updated);
        setCooldownSec(rem);
        if (rem > 0) {
          setError(`Terlalu banyak percobaan. Silakan tunggu ${rem} detik.`);
        } else {
          setError('PIN tidak cocok. Silakan coba lagi pelan-pelan.');
        }
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#111C18] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white border border-[#E0E6E3] rounded-2xl p-7 space-y-5">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-semibold text-[#111C18]">Lunasi Terkunci</h1>
          <p className="text-xs text-[#52635B] leading-relaxed">
            Masukkan PIN keamanan lokal Anda untuk membuka data keuangan.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div role="alert" className="px-3.5 py-2.5 text-xs text-[#9A5B13] bg-[#FEF3C7] rounded-lg text-center">
              {cooldownSec > 0
                ? `Terlalu banyak percobaan. Silakan tunggu ${cooldownSec} detik.`
                : error}
            </div>
          )}

          <div>
            <label htmlFor="pin-unlock-input" className="sr-only">
              PIN Keamanan
            </label>
            <input
              id="pin-unlock-input"
              type="password"
              inputMode="numeric"
              autoFocus
              disabled={cooldownSec > 0}
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
              placeholder="••••••"
              className="w-full px-4 py-3 text-center text-2xl font-mono tracking-[0.45em] border border-[#D4DCD8] rounded-xl bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132] disabled:opacity-50"
            />
          </div>

          <button
            type="submit"
            disabled={checking || pin.length < 4 || cooldownSec > 0}
            className="w-full py-3 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-xl transition-colors"
          >
            {cooldownSec > 0
              ? `Tunggu ${cooldownSec} dtk...`
              : checking
              ? 'Memeriksa...'
              : 'Buka Kunci'}
          </button>
        </form>

        <button
          type="button"
          onClick={onResetAndSignOut}
          className="w-full text-xs text-[#73847C] hover:text-[#111C18] transition-colors"
        >
          Lupa PIN? Hapus kunci lokal &amp; keluar
        </button>
      </div>
    </div>
  );
}
