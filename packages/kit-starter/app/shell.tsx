import { CartDrawer, CheckoutButton, FulfillmentPicker, PoweredBy } from "@nomli/kit";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import { en } from "./strings";

const links = [
  { to: "/", label: en.navHome },
  { to: "/our-menu", label: en.navMenu },
  { to: "/about", label: en.navAbout },
  { to: "/locations", label: en.navLocations },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const [cartOpen, setCartOpen] = useState(false);
  return (
    <>
      <header>
        <nav aria-label={en.navLabel}>
          {links.map((l) => (
            <Link key={l.to} to={l.to}>
              {l.label}
            </Link>
          ))}
        </nav>
        <button type="button" onClick={() => setCartOpen(true)}>
          {en.cartOpen}
        </button>
        <FulfillmentPicker />
        <CheckoutButton />
      </header>
      <main>{children}</main>
      <footer>
        <PoweredBy />
      </footer>
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
    </>
  );
}
