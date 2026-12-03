import { EmailLayout } from "./layout";

export const SignInCodeTemplate = ({ code }: { code?: string }) => (
  <EmailLayout
    preview={`Your sign-in code is ${code}`}
    title="Your sign-in code"
    code={code}
    note="The code expires in 5 minutes. If you didn't try to sign in, you can safely ignore this email."
  >
    Enter this code in the app to sign in.
  </EmailLayout>
);

export default SignInCodeTemplate;
