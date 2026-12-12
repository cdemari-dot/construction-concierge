import { register } from "node:module";

// Node's test runner does not resolve the extensionless imports Next and TypeScript use.
register("./test-hook.mjs", import.meta.url);
