import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#92400E] bg-[#FEF3C7] border border-[#92400E]/20 rounded-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Mode offline — data tersimpan lokal akan sinkron saat online</span>
    </div>
  );
}
