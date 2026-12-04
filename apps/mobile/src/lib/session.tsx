import type { ReactNode } from "react";
import { expoClient } from "@better-auth/expo/client";
import { QueryClient } from "@tanstack/react-query";
import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { createContext, use, useEffect, useState } from "react";

import { configureClient } from "@kan/api-client/config";

const SERVER_KEY = "kan_server";
const COOKIE_PREFIX_KEY = "kan_cookie_prefix";

// Self-hosters pick their own server from the sign-in screen. Override for
// development with EXPO_PUBLIC_KAN_SERVER, e.g. http://localhost:3000.
export const DEFAULT_SERVER =
  (process.env.EXPO_PUBLIC_KAN_SERVER as string | undefined) ??
  "https://kan.bn";
// The default server's; self-hosted servers report theirs from /sign-in-methods.
const DEFAULT_COOKIE_PREFIX = "kan";
const STORAGE_PREFIX = "kan";

export const queryClient = new QueryClient();

const createClient = (server: string, cookiePrefix: string) =>
  createAuthClient({
    baseURL: `${server}/api/auth`,
    plugins: [
      expoClient({
        scheme: "kan",
        storagePrefix: STORAGE_PREFIX,
        cookiePrefix,
        storage: SecureStore,
      }),
      emailOTPClient(),
    ],
  });

export type AuthClient = ReturnType<typeof createClient>;

// Configured before anything renders, so no query runs against the wrong server.
const connect = (server: string, cookiePrefix: string) => {
  const auth = createClient(server, cookiePrefix);
  configureClient({
    baseUrl: `${server}/api/v1`,
    getHeaders: async () => ({ cookie: await auth.getCookie() }),
    onUnauthorized: () => void signOut(auth),
  });
  return auth;
};

// The server may be unreachable, so the stored session is cleared regardless;
// otherwise it would be sent to whichever server comes next.
export const signOut = async (auth: AuthClient) => {
  await auth.signOut().catch(() => undefined);
  await SecureStore.deleteItemAsync(`${STORAGE_PREFIX}_cookie`);
  await SecureStore.deleteItemAsync(`${STORAGE_PREFIX}_session_data`);
  queryClient.clear();
  auth.$store.notify("$sessionSignal");
};

interface Session {
  server: string;
  auth: AuthClient;
  // null goes back to the default server
  setServer: (server: string | null, cookiePrefix?: string) => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  // undefined until the saved server has been read
  const [state, setState] = useState<
    { server: string; auth: AuthClient } | undefined
  >();

  useEffect(() => {
    void Promise.all([
      SecureStore.getItemAsync(SERVER_KEY),
      SecureStore.getItemAsync(COOKIE_PREFIX_KEY),
    ]).then(([saved, prefix]) => {
      const server = saved ?? DEFAULT_SERVER;
      setState({
        server,
        auth: connect(server, prefix ?? DEFAULT_COOKIE_PREFIX),
      });
    });
  }, []);

  if (!state) return null;

  const setServer = async (next: string | null, cookiePrefix?: string) => {
    await signOut(state.auth);
    const prefix = (next && cookiePrefix) || DEFAULT_COOKIE_PREFIX;
    if (next) {
      await SecureStore.setItemAsync(SERVER_KEY, next);
      await SecureStore.setItemAsync(COOKIE_PREFIX_KEY, prefix);
    } else {
      await SecureStore.deleteItemAsync(SERVER_KEY);
      await SecureStore.deleteItemAsync(COOKIE_PREFIX_KEY);
    }
    const server = next ?? DEFAULT_SERVER;
    setState({ server, auth: connect(server, prefix) });
  };

  return (
    <SessionContext value={{ ...state, setServer }}>{children}</SessionContext>
  );
}

export function useSession() {
  const session = use(SessionContext);
  if (!session) throw new Error("useSession must be used in SessionProvider");
  return session;
}
