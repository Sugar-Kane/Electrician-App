import { CURRENT_VERSION } from "./releases.ts";

/**
 * The one description of where you can go.
 *
 * There used to be twenty menu entries pointing at about ten pages. Six were
 * query strings on a page already in the list — "Jobs" was `/schedule?view=jobs`
 * sitting directly under "Schedule", "Reports" was `/invoices?status=paid`
 * under "Invoices" — and one was an anchor. A menu that lists the same page
 * three times is not a menu, it is a set of bookmarks, and it leaves you unable
 * to tell where you are because two entries light up at once.
 *
 * Those are gone. What is left is destinations, grouped by the part of the
 * business they belong to. Views within a page are the page's own tabs, which
 * is where a filter belongs.
 *
 * Import-free so the grouping and the "where am I" logic can be tested without
 * rendering anything.
 */

export type NavItem = {
  label: string;
  href: string;
  /** Lucide icon name, resolved by the component that renders it. */
  icon: string;
  description: string;
};

export type NavSection = {
  /** Shown above the group. Empty means the group carries no heading. */
  title: string;
  items: NavItem[];
};

/**
 * The menu, in the order an electrician's day runs.
 *
 * Section names are the trade's, not the software's. "Work" held Stock and
 * "Field" held Materials, which are the same parts; "Money" and "Setup" are
 * categories nobody says out loud.
 *
 * Two duplicate pairs are gone. Crew and Team were the same people behind two
 * labels, and Stock and Materials were the same parts — /materials already
 * linked to /inventory for its own data. One destination each.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: "",
    items: [
      {
        label: "Today",
        href: "/",
        icon: "LayoutDashboard",
        description: "The next job, and what needs you",
      },
    ],
  },
  /*
   * The daily places, in the order the audit's job runs: the work, the people
   * it is for, what they are saying, the parts, and the money.
   */
  {
    title: "Work",
    items: [
      {
        label: "Jobs",
        href: "/jobs",
        icon: "ClipboardList",
        description: "Every job, by where it stands",
      },
      {
        label: "Customers",
        href: "/customers",
        icon: "Contact",
        description: "Everyone you have worked for",
      },
      {
        label: "Messages",
        href: "/messages",
        icon: "MessagesSquare",
        description: "Texts to and from customers",
      },
      {
        label: "Materials",
        href: "/materials",
        icon: "Package",
        description: "What is on the van, and what to buy",
      },
      {
        label: "Invoices",
        href: "/invoices",
        icon: "ReceiptText",
        description: "Billing and what is owed",
      },
    ],
  },
  /*
   * Everything used now and then. Search, New job and Ask Volteira are not
   * here: they sit in the top bar on every screen, once.
   */
  {
    title: "More",
    items: [
      {
        label: "AI operations",
        href: "/operations",
        icon: "ListChecks",
        description: "Review business actions and AI activity",
      },
      {
        label: "Booking requests",
        href: "/booking-requests",
        icon: "Inbox",
        description: "What customers have asked for",
      },
      {
        label: "Route",
        href: "/route",
        icon: "Route",
        description: "Today's driving order",
      },
      {
        label: "Team",
        href: "/technicians",
        icon: "UsersRound",
        description: "Who is working, their hours and time off",
      },
      {
        label: "Reports",
        href: "/reports",
        icon: "ChartNoAxesColumn",
        description: "Money in, money owed, activity",
      },
      {
        label: "Files",
        href: "/files",
        icon: "FolderOpen",
        description: "Documents and photos",
      },
    ],
  },
];

/**
 * In the top bar of every screen rather than in a list: finding something,
 * starting a job, and asking the assistant are things done from anywhere.
 */
export const TOP_BAR_ITEMS: NavItem[] = [
  {
    label: "Search",
    href: "/search",
    icon: "Search",
    description: "Find a customer, job or invoice",
  },
  {
    label: "Ask Volteira",
    href: "/assistant",
    icon: "MessageCircle",
    description: "Ask about jobs, invoices, stock and code",
  },
];

/**
 * What lives behind the avatar, top right.
 *
 * Settings and Your account used to be a "Setup" section at the bottom of the
 * menu, which put them in the same list as the work — Schedule, Invoices,
 * Stock. They are not work. They are the two things somebody goes looking for
 * *about themselves and their business*, and every other app on the phone puts
 * those behind the picture of your face in the corner.
 *
 * Same shape as a nav item, and rendered through the same icon resolver, so
 * there is one description of a destination rather than two.
 */
export const ACCOUNT_MENU_ITEMS: NavItem[] = [
  {
    label: "Settings",
    href: "/settings",
    icon: "Settings",
    description: "Business, payments, texts, apps",
  },
  {
    label: "Get paid online",
    href: "/settings/payments",
    icon: "Landmark",
    description: "Card and bank payments with Stripe",
  },
  {
    label: "My account",
    href: "/account",
    icon: "UserRound",
    description: "Profile, password, plan",
  },
  {
    label: "What's new",
    href: "/changelog",
    icon: "Sparkles",
    description: `Volteira v${CURRENT_VERSION}: latest updates`,
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => section.items);

/** Everywhere a person can get to from the chrome, menu and avatar together. */
export const ALL_DESTINATIONS: NavItem[] = [...ALL_NAV_ITEMS, ...TOP_BAR_ITEMS, ...ACCOUNT_MENU_ITEMS];

/**
 * Which menu entry the page you are on belongs to.
 *
 * Matched on pathname alone. A query string picks a view within a page, and
 * highlighting nothing while somebody is on /invoices?status=overdue would be
 * worse than highlighting Invoices. Deeper paths fall back to their parent, so
 * a job opened from the schedule still reads as Schedule and a single thread
 * still reads as Messages.
 *
 * Returns the href rather than an index, so a caller compares like with like.
 */
export function activeNavHref(
  pathname: string,
  items: NavItem[] = ALL_NAV_ITEMS,
): string | null {
  if (!pathname) return null;

  // usePathname() hands over a bare path, but this is a pure function and a
  // caller with a full href should not silently match nothing.
  const path = pathname.split(/[?#]/)[0] ?? "";
  if (!path) return null;

  const exact = items.find((item) => item.href === path);
  if (exact) return exact.href;

  // Longest match wins, so /settings/team picks Settings rather than anything
  // shorter that also happens to prefix it.
  const nested = items
    .filter((item) => item.href !== "/" && path.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (nested) return nested.href;

  // Records opened from a list belong to that list, even though their URL does
  // not sit underneath it.
  if (path.startsWith("/booking/")) return "/booking-requests";
  // The calendar is the jobs list drawn by day, reached from its toggle.
  if (path === "/schedule" || path.startsWith("/schedule/")) return "/jobs";

  return null;
}

/**
 * The four destinations that get a permanent place under the thumb.
 *
 * Everything else lives behind More. Kept here rather than in the component so
 * the bottom bar and the "am I somewhere in the menu" test cannot drift apart.
 *
 * Materials took the assistant's place: it is where an electrician goes every
 * day, and the assistant is a button in the top bar on every screen.
 */
export const BOTTOM_NAV_HREFS = ["/", "/jobs", "/materials", "/messages"] as const;

/**
 * Whether the current page is one of the permanent four.
 *
 * When it is not, More is lit — because the page you are on did come from that
 * menu, and a bottom bar with nothing highlighted reads as "you are nowhere".
 */
export function isBeyondBottomNav(pathname: string): boolean {
  const active = activeNavHref(pathname);
  if (!active) return false;
  return !BOTTOM_NAV_HREFS.includes(active as (typeof BOTTOM_NAV_HREFS)[number]);
}

/** The entry itself, for a header that wants to name where you are. */
export function activeNavItem(pathname: string): NavItem | null {
  const href = activeNavHref(pathname);
  return href ? (ALL_NAV_ITEMS.find((item) => item.href === href) ?? null) : null;
}

/**
 * Settings, grouped by who changes them and how often.
 *
 * The split that matters is business versus person. "Business timezone" used to
 * live on the account page next to the owner's own password, which is how an
 * electrician ends up hunting through their profile for the setting that
 * decides what time the phone assistant offers customers.
 */
export type SettingsLink = {
  label: string;
  href: string;
  icon: string;
  description: string;
  /** Other words people type when looking for it, for the settings search. */
  keywords?: string[];
};

export type SettingsGroup = {
  title: string;
  blurb: string;
  links: SettingsLink[];
};

export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    // First, because it is the one people come looking for and the one that
    // decides whether the business gets paid.
    title: "Get paid",
    blurb: "Take card and bank payments from customers.",
    links: [
      {
        label: "Get paid online",
        href: "/settings/payments",
        icon: "Landmark",
        description: "Connect Stripe so customers can pay invoices and deposits by card or bank",
        keywords: ["stripe", "payments", "card", "bank", "ach", "deposit", "invoice", "payout", "money", "connect"],
      },
    ],
  },
  {
    title: "Your business",
    blurb: "How your business works, for everyone on your team.",
    links: [
      {
        label: "Business info",
        href: "/settings/business",
        icon: "Building2",
        description: "Name, phone, timezone, service area, markup",
        keywords: ["company", "address", "timezone", "hours", "area", "radius", "markup", "booking page"],
      },
      {
        label: "Your team",
        href: "/technicians",
        icon: "UsersRound",
        description: "Add electricians, set hours and access",
        keywords: ["staff", "technicians", "employees", "invite", "users", "roles"],
      },
      {
        label: "Customer contract",
        href: "/settings/contract",
        icon: "FileText",
        description: "The agreement customers sign before work starts",
        keywords: ["agreement", "signature", "terms", "warranty"],
      },
      {
        label: "Volteira agreements",
        href: "/settings/agreements",
        icon: "FileText",
        description: "Your terms with Volteira and what you've accepted",
        keywords: ["terms", "terms of service", "privacy", "dpa", "subprocessors", "agreement"],
      },
      {
        label: "Records and legal holds",
        href: "/settings/records",
        icon: "FileText",
        description: "How long contracts and payments are kept, and holds during a dispute",
        keywords: ["retention", "legal hold", "delete", "records", "litigation", "dispute", "archive"],
      },
      {
        label: "Job alerts",
        href: "/settings/notifications",
        icon: "BellRing",
        description: "Who gets told when a new job is booked",
        keywords: ["notifications", "booking", "alerts", "email", "text"],
      },
    ],
  },
  {
    title: "Texting customers",
    blurb: "What Volteira sends customers for you.",
    links: [
      {
        label: "Auto texts",
        href: "/settings/messages",
        icon: "MessagesSquare",
        description: "Reminders and updates texted to customers",
        keywords: ["sms", "messages", "reminders", "templates", "ai", "assistant"],
      },
      {
        // Beside the texts: both go out in the business's name without anybody
        // pressing send.
        label: "Job write-ups",
        href: "/settings/journal",
        icon: "Newspaper",
        description: "Finished jobs posted as pages on your website",
        keywords: ["journal", "blog", "seo", "website", "portfolio"],
      },
      {
        label: "Legal pages",
        href: "/settings/legal",
        icon: "ScrollText",
        description: "Privacy policy and texting terms",
        keywords: ["privacy", "terms", "compliance", "10dlc", "carrier"],
      },
    ],
  },
  {
    title: "Apps",
    blurb: "Other tools Volteira works with.",
    links: [
      {
        label: "Use in ChatGPT or Claude",
        href: "/settings/chatgpt",
        icon: "Sparkles",
        description: "Run your day by asking ChatGPT or Claude: today's jobs, new jobs, invoices",
        keywords: ["chatgpt", "claude", "openai", "anthropic", "ai", "assistant", "mcp", "connect", "voice"],
      },
      {
        label: "Connected apps",
        href: "/settings/integrations",
        icon: "PlugZap",
        description: "Your website form, Google Calendar, suppliers",
        keywords: ["integrations", "website", "calendar", "google", "lowes", "home depot", "suppliers", "api"],
      },
    ],
  },
  {
    title: "You",
    blurb: "Just for your own sign-in.",
    links: [
      {
        label: "My profile",
        href: "/account?section=profile",
        icon: "UserRound",
        description: "Your name, photo, email, phone",
        keywords: ["account", "name", "photo", "email", "phone"],
      },
      {
        label: "Look and alerts",
        href: "/account?section=preferences",
        icon: "Settings2",
        description: "Dark or light, text size, maps app, notifications",
        keywords: ["preferences", "theme", "dark mode", "font", "maps", "notifications"],
      },
      {
        label: "Password",
        href: "/account?section=security",
        icon: "KeyRound",
        description: "Change your password",
        keywords: ["security", "login", "sign in"],
      },
      {
        label: "Two-step sign-in",
        href: "/settings/security",
        icon: "KeyRound",
        description: "A code from your phone as well as your password",
        keywords: ["mfa", "2fa", "two-factor", "authenticator", "security", "code"],
      },
      {
        label: "Volteira plan",
        href: "/account?section=subscription",
        icon: "Sparkles",
        description: "What you pay for Volteira",
        keywords: ["subscription", "billing", "premium", "membership"],
      },
    ],
  },
];

export const ALL_SETTINGS_LINKS: SettingsLink[] = SETTINGS_GROUPS.flatMap(
  (group) => group.links,
);
