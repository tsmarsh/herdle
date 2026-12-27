import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tailoredshapes.herdle',
  appName: 'Herdle',
  webDir: 'www',
  ios: {
    // Both pages use viewport-fit=cover and apply safe-area-inset in CSS.
    // Keep WKWebView from adding the same insets a second time.
    contentInset: 'never',
    backgroundColor: '#6BAE88',
  },
};

export default config;
