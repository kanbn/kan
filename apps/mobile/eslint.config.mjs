import baseConfig from "@kan/eslint-config/base";
import reactConfig from "@kan/eslint-config/react";

/** @type {import('typescript-eslint').Config} */
export default [{ ignores: [".expo/**"] }, ...baseConfig, ...reactConfig];
