# AGENTS.md

The Kan iOS and Android app. See `README.md` for running it locally.

## Stack

- Expo (SDK 58) with Expo Router; screens live in `src/app/`
- Server state through the generated hooks in `@kan/api-client/hooks`, the same as web
- Better Auth's Expo client for sessions, stored in SecureStore

## Structure

- `src/app/_layout.tsx` - providers, fonts, navigation theme, and the signed-in / signed-out route guards (`Stack.Protected`)
- `src/lib/session.tsx` - the chosen server, the auth client, and `configureClient` pointing the API hooks at `<server>/api/v1`
- `src/lib/workspace.tsx` - the current workspace, remembered per device
- `src/lib/ui.tsx` - colours, styles and shared components
- `src/lib/rich-text.tsx` - renders the HTML web's editor saves (descriptions, comments) as native text
- `src/lib/activity.ts` - card activity wording and icons, mirroring web's `ActivityList`

## Conventions

- **Any server:** the app talks to kan.bn or a self-hosted server picked at runtime. Never hard-code a server, and read what a server supports from it (e.g. `/api/auth/sign-in-methods`) rather than from env.
- **Data:** use the generated hooks; only auth endpoints are fetched directly.
- **Look and behaviour follow web:** colours in `ui.tsx` mirror the `light-*` / `dark-*` tokens in `apps/web/src/styles/globals.css`, and components mirror their web counterparts (e.g. the board card mirrors `apps/web/src/views/board/components/Card.tsx`). Check the web version before building a screen.
- **Styles:** get `{ colors, styles }` from `useTheme()` so light and dark mode both work. Use `fontWeight` in styles; `withFont` swaps it for the matching Plus Jakarta Sans family, since React Native drops a custom font when a weight is also set.
- **Native headers:** give a custom `headerTitle` a fixed width; iOS sizes it once and cuts off content that changes after the first render.
- **Dependencies:** add native modules with `npx expo install <package>` so versions match the Expo SDK and Expo Go.
- **i18n:** not set up yet; strings are plain English for now.

## Checks

- `pnpm --filter @kan/mobile lint`
- `pnpm --filter @kan/mobile typecheck`
