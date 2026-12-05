import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans/400Regular";
import { PlusJakartaSans_400Regular_Italic } from "@expo-google-fonts/plus-jakarta-sans/400Regular_Italic";
import { PlusJakartaSans_500Medium } from "@expo-google-fonts/plus-jakarta-sans/500Medium";
import { PlusJakartaSans_600SemiBold } from "@expo-google-fonts/plus-jakarta-sans/600SemiBold";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { PlusJakartaSans_700Bold_Italic } from "@expo-google-fonts/plus-jakarta-sans/700Bold_Italic";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";

import { queryClient, SessionProvider, useSession } from "~/lib/session";
import { CloseButton, FONTS, useTheme } from "~/lib/ui";
import { WorkspaceProvider } from "~/lib/workspace";

// Without this the router falls back to the first route alphabetically,
// which opens the server modal before sign-in.
export const unstable_settings = { anchor: "sign-in" };

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_400Regular_Italic,
    PlusJakartaSans_700Bold_Italic,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });
  if (!fontsLoaded) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <WorkspaceProvider>
          <StatusBar style="auto" />
          <Routes />
        </WorkspaceProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}

function Routes() {
  const { auth } = useSession();
  const { data, isPending } = auth.useSession();
  const scheme = useColorScheme();
  const { colors } = useTheme();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
    },
    fonts: {
      regular: { fontFamily: FONTS["400"], fontWeight: "400" as const },
      medium: { fontFamily: FONTS["500"], fontWeight: "500" as const },
      bold: { fontFamily: FONTS["600"], fontWeight: "600" as const },
      heavy: { fontFamily: FONTS["700"], fontWeight: "700" as const },
    },
  };
  if (isPending) return null;
  const signedIn = !!data;

  return (
    <ThemeProvider value={theme}>
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
          // The native header ignores theme fonts, and drops a custom family
          // if a weight is also set, so name the weight's family directly.
          headerTitleStyle: { fontFamily: FONTS["600"] },
        }}
      >
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          <Stack.Screen
            name="server"
            options={{ presentation: "modal", title: "Server" }}
          />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" options={{ title: "Boards" }} />
          <Stack.Screen
            name="boards/[boardPublicId]"
            options={{ presentation: "card" }}
          />
          <Stack.Screen
            name="boards/[boardPublicId]/new-card"
            options={{
              presentation: "modal",
              title: "New card",
              headerLeft: () => <CloseButton />,
            }}
          />
          <Stack.Screen
            name="boards/[boardPublicId]/settings"
            options={{
              presentation: "modal",
              title: "Board settings",
              headerLeft: () => <CloseButton />,
            }}
          />
          <Stack.Screen
            name="cards/[cardPublicId]"
            options={{ presentation: "modal" }}
          />
          <Stack.Screen
            name="cards/[cardPublicId]/description"
            options={{
              presentation: "modal",
              title: "Description",
              headerLeft: () => <CloseButton />,
            }}
          />
          <Stack.Screen
            name="new-board"
            options={{
              presentation: "modal",
              title: "New board",
              headerLeft: () => <CloseButton />,
            }}
          />
          <Stack.Screen
            name="new-workspace"
            options={{
              presentation: "modal",
              title: "New workspace",
              headerLeft: () => <CloseButton />,
            }}
          />
          <Stack.Screen
            name="workspaces"
            options={{
              presentation: "modal",
              title: "Workspaces",
              headerLeft: () => <CloseButton />,
            }}
          />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
