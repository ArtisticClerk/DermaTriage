import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The Android app is a thin shell around the deployed web app, so the
 * /api/analyze endpoint (and the API key) stay on the server.
 * Set CAP_SERVER_URL to your deployed HTTPS origin before `npx cap sync`.
 */
const serverUrl = process.env.CAP_SERVER_URL;

const config: CapacitorConfig = {
  appId: "com.artisticclerk.dermatriage",
  appName: "DermaTriage",
  webDir: "capacitor-shell",
  backgroundColor: "#F8F9FA",
  server: serverUrl ? { url: serverUrl, cleartext: false } : undefined,
  android: { allowMixedContent: false },
};

export default config;
