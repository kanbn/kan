import type { ReactNode } from "react";
import { expoClient } from "@better-auth/expo/client";
import { QueryClient } from "@tanstack/react-query";
import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { createContext, use, useEffect, useState } from "react";

import { configureClient } from "@kan/api-client/config";

const SERVER_KEY = "kan_server";

// Self-hosters pick their own server from the sign-in screen. Override for
// development with EXPO_PUBLIC_KAN_SERVER, e.g. http://localhost:3000.
export const DEFAULT_SERVER =
  (process.env.EXPO_PUBLIC_KAN_SERVER as string | undefined) ??
  "https://kan.bn";
const STORAGE_PREFIX = "kan";

export const queryClient = new QueryClient();

const createClient = (server: string) =>
  createAuthClient({
    baseURL: `${server}/api/auth`,
    plugins: [
      expoClient({
        scheme: "kan",
        storagePrefix: STORAGE_PREFIX,
        cookiePrefix: "kan",
        storage: SecureStore,
      }),
      emailOTPClient(),
    ],
  });

export type AuthClient = ReturnType<typeof createClient>;

// Configured before anything renders, so no query runs against the wrong server.
const connect = (server: string) => {
  const auth = createClient(server);
  configureClient({
    baseUrl: `${server}/api/v1`,
    getHeaders: async () => ({ cookie: await auth.getCookie() }),
    onUnauthorized: () => void signOut(auth),
  });
  return auth;
};

export const signOut = async (auth: AuthClient) => {
  await auth.signOut();
  queryClient.clear();
};

interface Session {
  server: string;
  auth: AuthClient;
  // null goes back to the default server
  setServer: (server: string | null) => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  // undefined until the saved server has been read
  const [state, setState] = useState<
    { server: string; auth: AuthClient } | undefined
  >();

  useEffect(() => {
    void SecureStore.getItemAsync(SERVER_KEY).then((saved) => {
      const server = saved ?? DEFAULT_SERVER;
      setState({ server, auth: connect(server) });
    });
  }, []);

  if (!state) return null;

  const setServer = async (next: string | null) => {
    await signOut(state.auth);
    if (next) await SecureStore.setItemAsync(SERVER_KEY, next);
    else await SecureStore.deleteItemAsync(SERVER_KEY);
    const server = next ?? DEFAULT_SERVER;
    setState({ server, auth: connect(server) });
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
