import {
  Form,
  Host,
  HStack,
  Image,
  RNHostView,
  Section,
  Spacer,
  Button as SwiftButton,
  Text as SwiftText,
} from "@expo/ui/swift-ui";
import { accessibilityAddTraits, tint } from "@expo/ui/swift-ui/modifiers";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { FlatList, Platform, Pressable, Text } from "react-native";

import { signOut, useSession } from "~/lib/session";
import { Button, useTheme, WorkspaceBadge } from "~/lib/ui";
import { useCurrentWorkspace } from "~/lib/workspace";

export default function WorkspacesScreen() {
  const { colors, styles } = useTheme();
  const { auth } = useSession();
  const { workspaces, current, select, error, isPending } =
    useCurrentWorkspace();
  const choose = (publicId: string) => {
    select(publicId);
    router.back();
  };
  const empty = isPending
    ? "Loading…"
    : (error?.message ?? "No workspaces yet");

  if (Platform.OS === "ios") {
    return (
      <Host style={{ flex: 1 }}>
        <Form>
          <Section>
            {workspaces.length ? (
              workspaces.map((w) => (
                <SwiftButton
                  key={w.publicId}
                  modifiers={[
                    tint(colors.text),
                    ...(w.publicId === current?.publicId
                      ? [accessibilityAddTraits(["isSelected"])]
                      : []),
                  ]}
                  onPress={() => choose(w.publicId)}
                >
                  <HStack spacing={12}>
                    <RNHostView matchContents>
                      <WorkspaceBadge name={w.name} />
                    </RNHostView>
                    <SwiftText>{w.name}</SwiftText>
                    <Spacer />
                    {w.publicId === current?.publicId && (
                      <Image systemName="checkmark" size={15} />
                    )}
                  </HStack>
                </SwiftButton>
              ))
            ) : (
              <SwiftText>{empty}</SwiftText>
            )}
          </Section>
          <Section>
            <SwiftButton
              modifiers={[tint(colors.text)]}
              label="New workspace"
              systemImage="plus"
              onPress={() => router.push("/new-workspace")}
            />
          </Section>
          <Section>
            <SwiftButton
              role="destructive"
              label="Sign out"
              onPress={() => void signOut(auth)}
            />
          </Section>
        </Form>
      </Host>
    );
  }

  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={{ paddingVertical: 8 }}
      data={workspaces}
      keyExtractor={(w) => w.publicId}
      ListEmptyComponent={<Text style={styles.empty}>{empty}</Text>}
      renderItem={({ item: w }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: w.publicId === current?.publicId }}
          style={({ pressed }) => [
            styles.row,
            pressed && { backgroundColor: colors.column },
          ]}
          onPress={() => choose(w.publicId)}
        >
          <WorkspaceBadge name={w.name} />
          <Text style={styles.rowText} numberOfLines={1}>
            {w.name}
          </Text>
          {w.publicId === current?.publicId && (
            <Ionicons name="checkmark" size={16} color={colors.text} />
          )}
        </Pressable>
      )}
      ListFooterComponent={
        <>
          <Button
            title="New workspace"
            variant="link"
            onPress={() => router.push("/new-workspace")}
          />
          <Button
            title="Sign out"
            variant="link"
            onPress={() => void signOut(auth)}
          />
        </>
      }
    />
  );
}
