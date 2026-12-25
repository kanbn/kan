import { EmailLayout } from "./layout";

export const VerifyEmailTemplate = ({ verifyUrl }: { verifyUrl?: string }) => (
  <EmailLayout
    preview="Confirm your email address"
    title="Confirm your email"
    buttonLabel="Confirm email"
    buttonHref={verifyUrl}
    note="If you didn't create an account, you can safely ignore this email."
  >
    Click the button below to confirm this is your email address.
  </EmailLayout>
);

export default VerifyEmailTemplate;
