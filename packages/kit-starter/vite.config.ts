import { reactRouter } from "@react-router/dev/vite";
import { defineConfig, type Plugin } from "vite";

const key = process.env["VITE_NOMLI_KEY"] ?? process.env["NOMLI_PUBLISHABLE_KEY"] ?? "";
const api = process.env["VITE_NOMLI_API"] ?? "";

const requireKey: Plugin = {
  name: "require-publishable-key",
  apply: "build",
  buildStart() {
    if (key.startsWith("nomli_pk_")) return;
    this.error("Set NOMLI_PUBLISHABLE_KEY to your publishable key, which starts with nomli_pk_.");
  },
};

export default defineConfig({
  plugins: [requireKey, reactRouter()],
  define: {
    "import.meta.env.VITE_NOMLI_KEY": JSON.stringify(key),
    "import.meta.env.VITE_NOMLI_API": JSON.stringify(api),
  },
});
