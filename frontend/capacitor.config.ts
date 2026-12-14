import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'in.spendanalysis.app',
  appName: 'Traceit Money',
  webDir: 'dist',
  // Same light grey as the app and launch screen, so nothing flashes before the logo opening.
  backgroundColor: '#F2F2F4',
  plugins: {
    // The UI is always light, so always use dark status/gesture bar icons.
    SystemBars: {
      style: 'LIGHT'
    }
  }
};

export default config;
