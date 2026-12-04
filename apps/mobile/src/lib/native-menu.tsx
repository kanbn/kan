import type { ReactElement, ReactNode } from "react";
import { Host, Menu, RNHostView } from "@expo/ui/swift-ui";
import { menuActionDismissBehavior } from "@expo/ui/swift-ui/modifiers";

// iOS's own pull-down menu, opened from a React Native label. Multi-select
// menus stay open between taps. `fill` stretches the label across its row.
export function NativeMenu({
  label,
  keepOpen,
  fill,
  children,
}: {
  label: ReactElement;
  keepOpen?: boolean;
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <Host matchContents={!fill} style={fill ? { flex: 1 } : undefined}>
      <Menu
        modifiers={
          keepOpen ? [menuActionDismissBehavior("disabled")] : undefined
        }
        label={
          <RNHostView matchContents={fill ? { vertical: true } : true}>
            {label}
          </RNHostView>
        }
      >
        {children}
      </Menu>
    </Host>
  );
}
