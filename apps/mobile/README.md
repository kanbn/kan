# Kan mobile

The Kan app for iOS and Android, built with Expo. It talks to any Kan server (Kan Cloud or self-hosted) through `@kan/api-client`.

## Running locally

1. In `.env`, add `exp://` to `BETTER_AUTH_TRUSTED_ORIGINS` (comma-separated) so the server accepts Expo Go's callback address. Then start Kan from the repository root with `pnpm dev`.
2. In another terminal, run `pnpm --filter @kan/mobile start`.
3. Open the app:
   - **iOS Simulator:** press `i`. Start with `EXPO_PUBLIC_KAN_SERVER=http://localhost:3000` to use your local Kan instead of kan.bn, or pick it under "Use a different server".
   - **A phone:** scan the QR code with Expo Go, and use `http://<your computer's LAN IP>:3000` as the server.

## How it connects

- The app signs in to kan.bn by default. Self-hosters switch server from "Use a different server" under the sign-in options; the choice is stored on the device. The app calls `<server>/api/v1` and `<server>/api/auth`.
- Sign-in uses Better Auth's Expo client, which keeps the session cookie in SecureStore and sends it with every API request.
- The sign-in screen shows what the server reports at `/api/auth/sign-in-methods`: social providers (including OIDC, shown as SSO), email and password, and email sign-in codes.
- On iOS against kan.bn, Apple uses the native sign-in sheet. Its token is issued for the app's bundle ID (`bn.kan.app`), so the server needs `APPLE_APP_BUNDLE_IDENTIFIER=bn.kan.app`. It needs a development build: Expo Go's tokens carry Expo's bundle ID. Self-hosted servers use the browser flow below with their own Apple credentials.
- Social sign-in opens an in-app browser. The provider returns to the server's usual callback, and the server sends the session back to the app on its `kan://` scheme (`exp://` in Expo Go during development).
- Email sign-in sends a 6-digit code (Better Auth's email OTP) rather than a magic link, because a link would open the browser instead of the app.
