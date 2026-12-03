import FontAwesome5 from "@expo/vector-icons/FontAwesome5";
import { useQuery } from "@tanstack/react-query";
import * as AppleAuthentication from "expo-apple-authentication";
import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Text, View } from "react-native";

import { DEFAULT_SERVER, useSession } from "~/lib/session";
import { Button, Divider, ErrorText, Input, useTheme } from "~/lib/ui";

interface SignInMethods {
  social: string[];
  credentials: boolean;
  emailCode: boolean;
}

const LABELS: Record<string, string> = { github: "GitHub", oidc: "SSO" };
// FontAwesome brand icons, as on web's sign-in form.
const ICONS: Record<string, string> = { oidc: "openid" };
const ORDER = ["apple", "google"];

const label = (provider: string) =>
  LABELS[provider] ?? provider.charAt(0).toUpperCase() + provider.slice(1);

const byOrder = (a: string, b: string) =>
  (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99);

export default function SignInScreen() {
  const { colors, styles } = useTheme();
  const { auth, server } = useSession();
  const isDefault = server === DEFAULT_SERVER;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);

  const methods = useQuery({
    queryKey: ["sign-in-methods", server],
    queryFn: async () => {
      const response = await fetch(`${server}/api/auth/sign-in-methods`);
      if (!response.ok) throw new Error("This server needs updating");
      return (await response.json()) as SignInMethods;
    },
  });

  // Apple's native sheet issues tokens for this app's bundle ID, which only
  // the default server is set up to accept. Self-hosted servers use the
  // browser flow with their own credentials.
  const nativeApple = useQuery({
    queryKey: ["native-apple"],
    queryFn: () => AppleAuthentication.isAvailableAsync(),
    enabled: Platform.OS === "ios" && isDefault,
  });

  const run = async (
    key: string,
    action: () => Promise<{ error: { message?: string } | null }>,
    fallback: string,
  ) => {
    setLoading(key);
    setError(null);
    try {
      const result = await action();
      // On success the session updates and the layout moves on.
      if (result.error) setError(result.error.message ?? fallback);
      return !result.error;
    } catch {
      // Thrown rather than returned when the server can't be reached.
      setError(fallback);
      return false;
    } finally {
      setLoading(null);
    }
  };

  const signInWith = (provider: string) =>
    run(
      provider,
      () => auth.signIn.social({ provider, callbackURL: "/" }),
      "Couldn't sign in",
    );

  const signInWithApple = async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      const token = credential.identityToken;
      if (!token) throw new Error("Apple didn't return a token");
      await run(
        "apple",
        () =>
          auth.signIn.social({
            provider: "apple",
            // Apple only shares the name on the first sign-in.
            idToken: {
              token,
              user: {
                name: {
                  firstName: credential.fullName?.givenName ?? undefined,
                  lastName: credential.fullName?.familyName ?? undefined,
                },
              },
            },
          }),
        "Couldn't sign in with Apple",
      );
    } catch (e) {
      if ((e as { code?: string }).code === "ERR_REQUEST_CANCELED") return;
      setError("Couldn't sign in with Apple");
    }
  };

  const signInWithPassword = () =>
    run(
      "password",
      () => auth.signIn.email({ email: email.trim(), password }),
      "Couldn't sign in",
    );

  const sendCode = async () => {
    const address = email.trim();
    if (!address) return;
    const sent = await run(
      "send-code",
      () =>
        auth.emailOtp.sendVerificationOtp({ email: address, type: "sign-in" }),
      "Couldn't send a code",
    );
    if (sent) setCodeSentTo(address);
  };

  const signInWithCode = () =>
    run(
      "code",
      () =>
        auth.signIn.emailOtp({
          email: codeSentTo ?? "",
          otp: code.trim(),
        }),
      "That code didn't work",
    );

  const social = [...(methods.data?.social ?? [])].sort(byOrder);
  const hasEmail = methods.data?.credentials || methods.data?.emailCode;

  const icon = (provider: string) => (
    <FontAwesome5
      brand
      name={ICONS[provider] ?? provider}
      size={14}
      color={colors.onPrimary}
    />
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.form}>
      <View style={styles.formBody}>
        <Text style={styles.wordmark}>{new URL(server).host}</Text>
        <Text style={styles.title}>
          {codeSentTo ? "Check your inbox" : "Welcome back"}
        </Text>
        {methods.error && <ErrorText>{methods.error.message}</ErrorText>}

        {codeSentTo ? (
          <View style={styles.stack}>
            <Text style={[styles.subtitle, { marginBottom: 12 }]}>
              Enter the code we've sent to {codeSentTo}. It expires in 5
              minutes.
            </Text>
            <Input
              value={code}
              onChangeText={setCode}
              placeholder="Enter your code"
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              autoFocus
              onSubmitEditing={() => void signInWithCode()}
            />
            <ErrorText>{error}</ErrorText>
            <Button
              title="Sign in"
              onPress={() => void signInWithCode()}
              loading={loading === "code"}
            />
            <Button
              title="Use a different email"
              variant="link"
              onPress={() => {
                setCodeSentTo(null);
                setCode("");
                setError(null);
              }}
            />
          </View>
        ) : (
          <>
            {social.length > 0 && (
              <View style={styles.stack}>
                {social.map((provider) => (
                  <Button
                    key={provider}
                    title={`Continue with ${label(provider)}`}
                    icon={icon(provider)}
                    onPress={() =>
                      void (provider === "apple" && nativeApple.data
                        ? signInWithApple()
                        : signInWith(provider))
                    }
                    loading={loading === provider}
                  />
                ))}
              </View>
            )}
            {hasEmail && (
              <>
                {social.length > 0 && <Divider label="or" />}
                <View style={styles.stack}>
                  <Input
                    value={email}
                    onChangeText={setEmail}
                    placeholder="Enter your email address"
                    keyboardType="email-address"
                    autoComplete="email"
                    textContentType="emailAddress"
                    onSubmitEditing={() =>
                      void (methods.data?.credentials
                        ? signInWithPassword()
                        : sendCode())
                    }
                  />
                  {methods.data?.credentials && (
                    <Input
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Enter your password"
                      secureTextEntry
                      autoComplete="current-password"
                      textContentType="password"
                      onSubmitEditing={() => void signInWithPassword()}
                    />
                  )}
                  <ErrorText>{error}</ErrorText>
                  <View style={{ marginTop: 8, gap: 8 }}>
                    {methods.data?.credentials && (
                      <Button
                        title="Continue with email"
                        variant="secondary"
                        onPress={() => void signInWithPassword()}
                        loading={loading === "password"}
                      />
                    )}
                    {methods.data?.emailCode && (
                      <Button
                        title={
                          methods.data.credentials
                            ? "Email me a sign-in code instead"
                            : "Continue with email"
                        }
                        variant={
                          methods.data.credentials ? "link" : "secondary"
                        }
                        onPress={() => void sendCode()}
                        loading={loading === "send-code"}
                      />
                    )}
                  </View>
                </View>
              </>
            )}
            {!hasEmail && <ErrorText>{error}</ErrorText>}
          </>
        )}

        <Button
          title={
            isDefault ? "Self-hosting? Use a different server" : "Change server"
          }
          variant="link"
          onPress={() => router.push("/server")}
        />
      </View>
    </KeyboardAvoidingView>
  );
}
