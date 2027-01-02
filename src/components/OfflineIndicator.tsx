import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#C69C3A]/45 bg-[#0F3D2E] px-3.5 py-2 text-xs font-medium text-[#F9F2DF] shadow-xl"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#E5C773]" />
      <span>Offline — showing saved stay info.</span>
    </div>
  );
}
