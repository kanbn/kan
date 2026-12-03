import type { ReactNode } from "react";
import type { StyleProp, TextStyle } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { ElementType, parseDocument } from "htmlparser2";
import { useMemo } from "react";
import { Linking, Text, View } from "react-native";

import { BOLD_ITALIC, FONTS, ITALIC, useTheme } from "./ui";

type Node = ReturnType<typeof parseDocument>["children"][number];
type Element = Extract<Node, { attribs: Record<string, string> }>;
interface Format {
  bold?: boolean;
  italic?: boolean;
}

const isElement = (node: Node): node is Element => "attribs" in node;

const BLOCKS = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "blockquote",
  "pre",
  "hr",
  "div",
]);

const isBlock = (node: Node) => isElement(node) && BLOCKS.has(node.name);

const face = ({ bold, italic }: Format) =>
  bold ? (italic ? BOLD_ITALIC : FONTS["700"]) : italic ? ITALIC : FONTS["400"];

export const openUrl = (url: string) =>
  void (
    /^https?:/i.test(url)
      ? WebBrowser.openBrowserAsync(url)
      : Linking.openURL(url)
  ).catch(() => undefined);

// The editor saves an emptied field as "<p></p>".
export const hasContent = (html: string | null | undefined) =>
  !!html &&
  (!!html.replace(/<[^>]*>/g, "").trim() || html.includes("data-youtube"));

type Styles = ReturnType<typeof useTheme>["styles"];

// Renders the HTML web's editor saves for descriptions and comments: the
// StarterKit tags plus links, mentions and YouTube embeds. Text written
// through the API may be plain text or Markdown, which shows as plain text.
export function RichText({ html }: { html: string }) {
  const { styles } = useTheme();
  const content = useMemo(
    () =>
      /<[a-z][^>]*>/i.test(html)
        ? render(parseDocument(html).children, styles)
        : html
            .trim()
            .split(/\n{2,}/)
            .map((para, i) => (
              <Text key={i} style={styles.prose}>
                {para}
              </Text>
            )),
    [html, styles],
  );
  return <View style={styles.richBlocks}>{content}</View>;
}

function render(nodes: Node[], styles: Styles) {
  const inline = (children: Node[], key: string, format: Format): ReactNode[] =>
    children.map((node, i) => {
      const k = `${key}.${i}`;
      if (node.type === ElementType.Text) return node.data;
      if (!isElement(node)) return null;
      const styled = (next: Format) => (
        <Text key={k} style={{ fontFamily: face(next) }}>
          {inline(node.children, k, next)}
        </Text>
      );
      const wrap = (style: StyleProp<TextStyle>, onPress?: () => void) => (
        <Text key={k} style={style} onPress={onPress}>
          {inline(node.children, k, format)}
        </Text>
      );
      switch (node.name) {
        case "br":
          return "\n";
        case "strong":
        case "b":
          return styled({ ...format, bold: true });
        case "em":
        case "i":
          return styled({ ...format, italic: true });
        case "s":
          return wrap({ textDecorationLine: "line-through" });
        case "code":
          return wrap(styles.code);
        case "a": {
          const href = node.attribs.href;
          return wrap(styles.richLink, href ? () => openUrl(href) : undefined);
        }
        case "span":
          return wrap(
            node.attribs["data-type"] === "mention"
              ? styles.mention
              : undefined,
          );
        default:
          return wrap(undefined);
      }
    });

  // Runs of inline nodes between blocks become one paragraph.
  const blocks = (
    children: Node[],
    key: string,
    textStyle: StyleProp<TextStyle>,
    format: Format,
  ): ReactNode[] => {
    const out: ReactNode[] = [];
    let run: Node[] = [];
    const flush = () => {
      const k = `${key}.${out.length}`;
      const text = inline(run, k, format);
      if (text.some((t) => typeof t !== "string" || t.trim()))
        out.push(
          <Text key={k} style={textStyle}>
            {text}
          </Text>,
        );
      run = [];
    };
    children.forEach((node) => {
      if (!isBlock(node)) {
        run.push(node);
        return;
      }
      flush();
      out.push(
        block(node as Element, `${key}.${out.length}`, textStyle, format),
      );
    });
    flush();
    return out;
  };

  const block = (
    node: Element,
    k: string,
    textStyle: StyleProp<TextStyle>,
    format: Format,
  ): ReactNode => {
    switch (node.name) {
      case "p":
        return (
          <Text key={k} style={textStyle}>
            {inline(node.children, k, format)}
          </Text>
        );
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        return (
          <Text
            key={k}
            style={
              node.name === "h1"
                ? styles.h1
                : node.name === "h2"
                  ? styles.h2
                  : styles.h3
            }
          >
            {inline(node.children, k, { ...format, bold: true })}
          </Text>
        );
      case "ul":
      case "ol": {
        const start = Number(node.attribs.start) || 1;
        return (
          <View key={k} style={styles.richBlocks}>
            {node.children.filter(isElement).map((item, i) => (
              <View key={`${k}.${i}`} style={styles.listRow}>
                <Text style={styles.listMarker}>
                  {node.name === "ol" ? `${start + i}.` : "•"}
                </Text>
                <View style={[styles.richBlocks, { flex: 1 }]}>
                  {blocks(item.children, `${k}.${i}`, styles.listText, format)}
                </View>
              </View>
            ))}
          </View>
        );
      }
      case "blockquote":
        return (
          <View key={k} style={[styles.richBlocks, styles.quote]}>
            {blocks(node.children, k, styles.quoteText, {
              ...format,
              italic: true,
            })}
          </View>
        );
      case "pre":
        return (
          <Text key={k} style={styles.pre}>
            {inline(node.children, k, format)}
          </Text>
        );
      case "hr":
        return <View key={k} style={styles.rule} />;
      default: {
        const url = node.attribs["data-url"];
        if ("data-youtube" in node.attribs && url)
          return (
            <Text key={k} style={[textStyle, styles.richLink]}>
              <Text onPress={() => openUrl(url)}>
                {node.attribs["data-title"] ?? "YouTube video"}
              </Text>
            </Text>
          );
        return (
          <View key={k} style={styles.richBlocks}>
            {blocks(node.children, k, textStyle, format)}
          </View>
        );
      }
    }
  };

  return blocks(nodes, "n", styles.prose, {});
}
