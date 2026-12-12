import { useSyncExternalStore } from 'react';

/** "Install app" support. Listens from the first import, because the browser offers installation very early. */

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e as InstallPromptEvent;
  changed();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  offer = null;
  changed();
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const standalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function useInstall() {
  const canPrompt = useSyncExternalStore(subscribe, () => offer !== null);
  const isInstalled = useSyncExternalStore(subscribe, () => installed || standalone());
  return {
    canPrompt,
    installed: isInstalled,
    /** Opens the browser's own install dialog. The offer can be used only once. */
    async install() {
      const current = offer;
      if (!current) return;
      await current.prompt();
      await current.userChoice;
      offer = null;
      changed();
    },
  };
}
