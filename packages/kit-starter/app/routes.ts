import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("about", "routes/about.tsx"),
  route("locations", "routes/locations.tsx"),
  route("our-menu", "routes/our-menu.tsx"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
