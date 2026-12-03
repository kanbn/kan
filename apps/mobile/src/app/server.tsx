import { router, Stack } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Text, View } from "react-native";

import { DEFAULT_SERVER, useSession } from "~/lib/session";
import { Button, CloseButton, ErrorText, Input, useTheme } from "~/lib/ui";

const normalise = (input: string) => {
  const url = input.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
};

export default function ServerScreen() {
  const { styles } = useTheme();
  const { server, setServer } = useSession();
  const isDefault = server === DEFAULT_SERVER;
  const [url, setUrl] = useState(isDefault ? "" : server);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const connect = async () => {
    if (!url.trim()) return;
    const next = normalise(url);
    setLoading(true);
    setError(null);
    try {
      // Only Kan servers answer this, so it also catches typos and other sites.
      const response = await fetch(`${next}/api/auth/sign-in-methods`);
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const { cookiePrefix } = (await response.json()) as {
        cookiePrefix?: string;
      };
      await setServer(next, cookiePrefix);
      router.back();
    } catch {
      setError(
        `Couldn't connect to ${next}. Check the address, and that the server runs a recent version of Kan.`,
      );
      setLoading(false);
    }
  };

  const switchToDefault = async () => {
    await setServer(null);
    router.back();
  };

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.form, { paddingTop: 32 }]}
    >
      <Stack.Screen options={{ headerRight: () => <CloseButton /> }} />
      <View style={styles.formBody}>
        <Text style={styles.subtitle}>
          Enter the address of your self-hosted Kan server.
        </Text>
        <View style={styles.stack}>
          <Input
            value={url}
            onChangeText={setUrl}
            keyboardType="url"
            placeholder="https://kan.example.com"
            autoFocus
            onSubmitEditing={() => void connect()}
          />
          <ErrorText>{error}</ErrorText>
          <Button
            title="Connect"
            onPress={() => void connect()}
            loading={loading}
          />
        </View>
        {!isDefault && (
          <Button
            title={`Use ${new URL(DEFAULT_SERVER).host} instead`}
            variant="link"
            onPress={() => void switchToDefault()}
          />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
