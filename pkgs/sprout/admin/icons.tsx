import type { PropsWithChildren } from "hono/jsx";

/** Next to a text that says the same, so screen readers skip it. */
const Icon = ({ children }: PropsWithChildren) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    class="size-4 shrink-0"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {children}
  </svg>
);

export const HomeIcon = () => (
  <Icon>
    <path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" />
  </Icon>
);

export const UsersIcon = () => (
  <Icon>
    <circle cx="9" cy="8" r="4" />
    <path d="M2 20a7 7 0 0 1 14 0M16 4.5a4 4 0 0 1 0 7M19 14.5a7 7 0 0 1 3 5.5" />
  </Icon>
);

export const RolesIcon = () => (
  <Icon>
    <path d="M12 3 4 6v6c0 4.5 3.2 7.6 8 9 4.8-1.4 8-4.5 8-9V6zM9 12l2 2 4-4" />
  </Icon>
);

export const ModelIcon = () => (
  <Icon>
    <path d="M4 5h16v14H4zM4 10h16M10 10v9" />
  </Icon>
);

export const PluginIcon = () => (
  <Icon>
    <path d="m12 3 9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5" />
  </Icon>
);

export const AccessIcon = () => (
  <Icon>
    <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />
  </Icon>
);
