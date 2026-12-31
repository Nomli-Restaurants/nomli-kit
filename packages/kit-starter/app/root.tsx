import { NomliProvider } from "@nomli/kit";
import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";
import config from "../nomli.json";
import { Shell } from "./shell";

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const apiBase = import.meta.env.VITE_NOMLI_API;
  return (
    <NomliProvider
      publishableKey={import.meta.env.VITE_NOMLI_KEY}
      tenant={config.tenant}
      {...(apiBase ? { apiBase } : {})}
    >
      <Shell>
        <Outlet />
      </Shell>
    </NomliProvider>
  );
}
