/**
 * Helper to create mock Astro props
 * Adds common Astro client directives as undefined to match runtime behavior
 */
export function createAstroProps(props: Record<string, unknown> = {}) {
  return {
    ...props,
    "client:load": undefined,
    "client:idle": undefined,
    "client:visible": undefined,
    "client:media": undefined,
    "client:only": undefined,
  };
}

/**
 * Helper to mock Astro's Image component props
 */
export function createAstroImageProps(props: Record<string, unknown> = {}) {
  return {
    src: "/placeholder.jpg",
    alt: "Test image",
    width: 100,
    height: 100,
    format: "webp",
    ...props,
  };
}

interface NavDropdownItem {
  title: string;
  href: string;
}

interface NavItem {
  title: string;
  href: string;
  hidden: boolean;
  dropdown?: NavDropdownItem[];
}

/**
 * Create mock navigation data for testing
 */
export function createMockNavData(
  overrides: Partial<NavItem>[] = [],
): NavItem[] {
  return [
    {
      title: "Home",
      href: "/",
      hidden: false,
    },
    {
      title: "About",
      href: "/about",
      hidden: false,
    },
    {
      title: "Presentations",
      href: "/presentations",
      hidden: false,
    },
    {
      title: "Hidden Item",
      href: "/hidden",
      hidden: true,
    },
    {
      title: "Services",
      href: "/services",
      dropdown: [
        { title: "Consulting", href: "/services/consulting" },
        { title: "Training", href: "/services/training" },
      ],
      hidden: false,
    },
    ...(overrides as NavItem[]),
  ];
}

interface LayoutProps {
  type?: "blog" | "general";
  title: string;
  description: string;
  image?: ImageMetadata;
  authorsData?: any[];
  postFrontmatter?: any;
  noindex?: boolean;
}

/**
 * Create mock layout props for testing
 */
export function createMockLayoutProps(
  overrides: Partial<LayoutProps> = {},
): LayoutProps {
  return {
    title: "Test Page",
    description: "This is a test page description",
    type: "general",
    noindex: false,
    ...overrides,
  };
}
