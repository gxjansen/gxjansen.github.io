interface IndieProject {
  name: string;
  description: string;
  mainImage: string;

  link?: string;
  iconBgColor: string; // Tailwind color class for the icon background
  license?: string; // Optional license information
  tagline?: string; // Optional tagline, shown before the license
  githubUrl?: string; // Optional GitHub repository URL
  tangledUrl?: string; // Optional Tangled repository URL
}

export const indieProjects: IndieProject[] = [
  {
    name: "Sifa ID",
    description:
      "Replace your LinkedIn URL with a portable professional profile that updates itself from your real activity across the open web. Built on AT Protocol, EU-hosted, free, with no lock-in.",
    mainImage: "/icons/sifa-dark.svg",
    link: "https://sifa.id",
    iconBgColor: "bg-[#1a1a2e]",
    githubUrl: "https://github.com/singi-labs",
    tagline: "EU-hosted · Built on AT Protocol",
  },
  {
    name: "Barazo Forum",
    description:
      "Privacy-focused, decentralized forum software built on AT Protocol. Your identity. Your communities. Everywhere.",
    mainImage: "/icons/barazo-dark.svg",
    link: "https://barazo.forum",
    iconBgColor: "bg-[#1a1a2e]",
    githubUrl: "https://github.com/singi-labs",
    tagline: "EU-hosted · Built on AT Protocol",
    license: "MIT / AGPL-3.0",
  },
  {
    name: "Kootana",
    description:
      "Kootana makes your professional network useful at the events you already attend. See who you already know in the room, connect in a tap, and keep a record that follows you across every event.",
    mainImage: "/icons/kootana.svg",
    link: "https://kootana.social",
    iconBgColor: "bg-[#1C1B1A]",
    tagline: "EU-hosted · Built on AT Protocol",
  },
  {
    name: "uses.at",
    description:
      "List the apps, devices and services you use on one public page. Share your stack with one link. It's free and takes a few minutes.",
    mainImage: "/icons/uses-at.svg",
    link: "https://uses.at",
    tangledUrl: "https://tangled.org/singi.dev/uses-web",
    license: "MIT",
    iconBgColor: "bg-[#1a1a2e]",
    tagline: "EU-hosted · Built on AT Protocol",
  },
  {
    name: "n8n Pulse",
    description:
      "Community analytics dashboard for the n8n ecosystem. Track community growth, discover trending workflows, explore popular integrations, and build custom visualizations with the data playground.",
    mainImage: "/icons/n8n-pulse.svg",
    link: "https://n8n-pulse.gui.do/",
    iconBgColor: "bg-[#1a1a2e]",
    githubUrl: "https://github.com/gxjansen/n8n-stats",
    license: "MIT",
  },
  {
    name: "astro-md-alternate",
    description:
      'Astro integration that serves markdown versions of your content pages for AI agents and LLMs. Adds .md endpoints and auto-discovery via link rel="alternate" tags.',
    mainImage: "tabler:markdown",
    link: "https://www.npmjs.com/package/astro-md-alternate",
    iconBgColor: "bg-[#BC52EE]",
    githubUrl: "https://github.com/gxjansen/astro-md-alternate",
    license: "MIT",
  },
  {
    name: "Claude Code Meter",
    description:
      "macOS desktop widget that monitors Claude Code usage limits in real time. Displays both 5-hour and 7-day rolling windows with progress bars, countdown timers, and color-coded warnings via Ubersicht.",
    mainImage: "tabler:gauge",
    link: "https://github.com/gxjansen/claude-code-meter",
    iconBgColor: "bg-[#D97706]",
    githubUrl: "https://github.com/gxjansen/claude-code-meter",
    license: "MIT",
  },
  {
    name: "AI Consensus Answers",
    description:
      "n8n workflow that generates consensus-based answers by leveraging multiple AI models with a peer review system. Synthesizes responses across different AI systems to improve answer quality through comparative analysis.",
    mainImage: "/icons/n8n.svg",
    link: "https://n8n.io/workflows/11660-generate-consensus-answers-with-multiple-ai-models-and-peer-review-system/",
    iconBgColor: "bg-[#1a1a2e]",
    tagline: "Available for free on the n8n template marketplace",
  },
  {
    name: "Community Echo",
    description:
      "Tool to A) collect community activity from different sources, B) Determine the right internal team this post is relevant to and C) generate a short (Slack) message notifying this team of the activity.",
    mainImage: "tabler:speakerphone",
    link: "https://github.com/spryker-community/Echo",
    iconBgColor: "bg-[#EC008C]",
    githubUrl: "https://github.com/spryker-community/Echo",
    license: "MIT",
  },
  {
    name: "Transistor MCP",
    description:
      "This MCP server provides tools to interact with the <a href='https://transistor.fm/' target='_blank' rel='noopener noreferrer'>Transistor.fm</a> API, allowing you to manage podcasts, episodes, and view analytics.",
    mainImage: "/icons/transistor.svg",
    link: "https://github.com/gxjansen/Transistor-MCP",
    iconBgColor: "bg-[#FBC75D]",
    githubUrl: "https://github.com/gxjansen/Transistor-MCP",
    license: "MIT",
  },
  {
    name: "CRM LinkedIn Enricher",
    description:
      "n8n workflow that integrates LinkedIn profile scraping with Apify and NocoDB CRM. Automatically enriches and updates customer data with detailed LinkedIn information for enhanced lead intelligence.",
    mainImage: "/icons/n8n.svg",
    link: "https://n8n.io/workflows/5258-enrich-linkedin-profiles-in-nocodb-crm-with-apify-scraper/",
    iconBgColor: "bg-[#1a1a2e]",
    tagline: "Available for free on the n8n template marketplace",
  },
  {
    name: "BlueSpark",
    description:
      "AI-powered conversation starter generator for BlueSky followers. You can use the SaaS version, run it locally or host it yourself (Netlify instructions included).",
    mainImage: "/icons/bluespark.svg",
    iconBgColor: "bg-black-600",
    githubUrl: "https://github.com/gxjansen/bluespark",
    license: "MIT",
  },
  {
    name: "SkyWatch",
    description:
      "BlueSky Follower Analytics & Management. Downloads all your followers, and allows you to filter/sort them based on their stats (followers, following, follower ratio, posts, posts/day, join date, last post date etc).",
    mainImage: "/icons/skywatch.svg",
    link: "https://github.com/gxjansen/SkyWatch",
    iconBgColor: "bg-black-500",
    githubUrl: "https://github.com/gxjansen/SkyWatch",
    license: "MIT",
  },
];
