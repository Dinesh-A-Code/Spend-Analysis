import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'in.spendanalysis.app',
  appName: 'Spend Analysis',
  webDir: 'dist',
  plugins: {
    // The UI is always dark, so always use light status/gesture bar icons.
    SystemBars: {
      style: 'LIGHT'
    }
  }
};

export default config;
