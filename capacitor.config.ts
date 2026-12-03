import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.neuropace.app',
  appName: 'NeuroPace',
  webDir: 'dist',
  android: {
    backgroundColor: '#F2F1EC',
  },
  ios: {
    backgroundColor: '#EFEEE8',
    contentInset: 'never',
    preferredContentMode: 'mobile',
    allowsLinkPreview: false,
  },
};

export default config;
