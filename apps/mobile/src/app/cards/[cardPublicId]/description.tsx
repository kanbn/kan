import type { EditorBridgeOptions } from "@10play/tentap-editor";
import {
  BlockquoteBridge,
  BoldBridge,
  BulletListBridge,
  CodeBridge,
  CoreBridge,
  darkEditorTheme,
  DEFAULT_TOOLBAR_ITEMS,
  EditorKeyboardAvoidingView,
  HardBreakBridge,
  HeadingBridge,
  HistoryBridge,
  ItalicBridge,
  LinkBridge,
  ListItemBridge,
  OrderedListBridge,
  PlaceholderBridge,
  RichText,
  StrikeBridge,
  Toolbar,
  useEditorBridge,
} from "@10play/tentap-editor";
import {
  router,
  Stack,
  useLocalSearchParams,
  usePreventRemove,
} from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useState } from "react";
import { Alert, Text, useColorScheme, View } from "react-native";

import { useGetCard } from "@kan/api-client/hooks";

import { useCardEdits } from "~/lib/card-edits";
import { useTheme } from "~/lib/ui";

// Only formatting web's editor keeps. TenTap's prebuilt editor still accepts
// pasted task lists, colours and images; only a custom editor bundle could
// leave them out.
const TOOLBAR_ITEMS = DEFAULT_TOOLBAR_ITEMS.filter(
  (item) => !["Task list", "Underline"].includes(item.label ?? ""),
);

export default function DescriptionScreen() {
  const { cardPublicId } = useLocalSearchParams<{ cardPublicId: string }>();
  const { styles } = useTheme();
  const card = useGetCard(cardPublicId);
  const data = card.data?.data;
  // The editor reads its content once, so it waits for the card.
  return data ? (
    <Editor cardPublicId={cardPublicId} description={data.description ?? ""} />
  ) : (
    <View style={styles.list}>
      <Text style={styles.empty}>
        {card.isPending ? "Loading…" : (card.error?.message ?? "")}
      </Text>
    </View>
  );
}

function Editor({
  cardPublicId,
  description,
}: {
  cardPublicId: string;
  description: string;
}) {
  const { colors } = useTheme();
  const dark = useColorScheme() === "dark";
  const edits = useCardEdits(cardPublicId);
  const [saving, setSaving] = useState(false);
  // TenTap rewrites web's HTML slightly, so "changed" means typed in, not a
  // different string.
  const [dirty, setDirty] = useState(false);
  const allowLeave = usePreventRemove(dirty, ({ repeat }) =>
    Alert.alert("Discard changes?", undefined, [
      { text: "Keep editing", style: "cancel" },
      {
        text: "Discard",
        style: "destructive",
        onPress: () => {
          setDirty(false);
          repeat();
        },
      },
    ]),
  );
  const headerHeight = useHeaderHeight();

  const css = `
    * { background-color: ${colors.background}; color: ${colors.text}; }
    body { font-family: -apple-system, system-ui, sans-serif; font-size: 15px;
      line-height: 1.5; }
    #root div .ProseMirror { padding: 0 20px; }
    a { color: ${colors.text}; }
    blockquote { border-left: 3px solid ${colors.border}; padding-left: 1rem; }
  `;
  // Typed loosely: the inferred union of every bridge is too deep for tsc.
  const bridges: NonNullable<EditorBridgeOptions["bridgeExtensions"]> = [
    CoreBridge,
    BoldBridge,
    ItalicBridge,
    StrikeBridge,
    CodeBridge,
    BlockquoteBridge,
    HeadingBridge,
    BulletListBridge,
    OrderedListBridge,
    ListItemBridge,
    HardBreakBridge,
    LinkBridge.configureExtension({ openOnClick: false }),
    HistoryBridge,
    PlaceholderBridge.configureExtension({ placeholder: "Add description…" }),
  ];
  // EditorTheme is too deep for tsc to compare against its partial type.
  const theme = (dark ? darkEditorTheme : undefined) as
    EditorBridgeOptions["theme"] | undefined;
  const editor = useEditorBridge({
    autofocus: true,
    avoidIosKeyboard: true,
    initialContent: description,
    theme,
    bridgeExtensions: bridges,
    onChange: () => setDirty(true),
  });
  // Bridges are read once, so later colours (light/dark) are injected.
  useEffect(() => editor.injectCSS(css, "kan"), [editor, css]);

  const save = async () => {
    setSaving(true);
    try {
      if (dirty) edits.update.mutate({ description: await editor.getHTML() });
      setDirty(false);
      allowLeave();
      router.back();
    } catch (error) {
      setSaving(false);
      Alert.alert("Couldn't read the description", (error as Error).message);
    }
  };

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          variant="done"
          tintColor={colors.text}
          disabled={saving}
          onPress={() => void save()}
        >
          Save
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <View
        style={{
          flex: 1,
          paddingTop: headerHeight + 12,
          backgroundColor: colors.background,
        }}
      >
        <RichText editor={editor} />
        <EditorKeyboardAvoidingView
          style={{ position: "absolute", width: "100%", bottom: 0 }}
        >
          <Toolbar editor={editor} items={TOOLBAR_ITEMS} />
        </EditorKeyboardAvoidingView>
      </View>
    </>
  );
}
