import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.borrowdesk.app',
  appName: 'BorrowDesk',
  webDir: 'www',
  loggingBehavior: 'none',
  server: { androidScheme: 'https', cleartext: true },
  android: { allowMixedContent: true },
};

export default config;
