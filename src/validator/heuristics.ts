// The validator's tunable data: thresholds, word lists and patterns.
//
// Every value here is a starting value, to be tuned against the first catalog
// (docs/spec/validator.md, ADR 0034). The pattern checks will sometimes be
// wrong; a line can be exempted with a keelson-ignore comment.

/** Estimated tokens: UTF-8 bytes divided by this. Reported as an estimate. */
export const BYTES_PER_TOKEN = 4;

export function estimateTokens(bytes: number): number {
  return Math.ceil(bytes / BYTES_PER_TOKEN);
}

export const LIMITS = {
  descriptionWarn: 350,
  descriptionError: 1024,
  skillBodyLinesWarn: 500,
  skillBodyTokensWarn: 5_000,
  skillBodyTokensError: 10_000,
  alwaysRuleTokensWarn: 800,
  alwaysRuleTokensError: 2_000,
  fileBytesWarn: 256 * 1024,
  fileBytesError: 1024 * 1024,
  packBytesWarn: 1024 * 1024,
  packBytesError: 5 * 1024 * 1024,
} as const;

/** Two auto skills overlap when their description word sets' Jaccard similarity reaches this. */
export const OVERLAP_THRESHOLD = 0.5;

/** Words ignored when comparing descriptions. */
export const STOPWORDS = new Set(
  (
    "a an and any are as at be been but by can do does for from has have how if in into is it its " +
    "of on or so such than that the their them then there these they this to use used uses using " +
    "was what when where which while who will with you your skill skills agent agents user users " +
    "task tasks work works working help helps"
  ).split(" "),
);

/** Words that make a sentence conditional, for links into suggested packs. */
export const CONDITIONAL_WORDS = ["if", "when", "unless"];

/**
 * Commands a fact covers (test, lint, build, install, dev, format). Matched
 * case-insensitively at word boundaries, in prose and in code.
 */
export const COMMAND_PATTERNS: readonly RegExp[] = [
  /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|lint|build|dev|start|format|typecheck)\b/i,
  /\b(?:npm\s+(?:ci|install|i)|pnpm\s+(?:install|i)|yarn\s+install|bun\s+install)\b/i,
  /\bnpx\s+(?:jest|vitest|mocha|eslint|prettier|tsc|biome|playwright\s+test)\b/i,
  /\b(?:python3?\s+-m\s+)?pytest\b/i,
  /\buv\s+(?:run|sync|pip\s+install)\b/i,
  /\bpoetry\s+(?:run|install)\b/i,
  /\bpip3?\s+install\b/i,
  /\bcargo\s+(?:test|build|clippy|fmt|run)\b/i,
  /\bgo\s+(?:test|build|vet|run)\b/i,
  /\bmake\s+(?:test|lint|build|install|dev|format|check|all)\b/i,
  /\b(?:\.\/)?gradlew?\s+(?:test|build|check|lint)\b/i,
  /\bmvn\s+(?:test|package|install|verify)\b/i,
  /\bdotnet\s+(?:test|build|restore|format)\b/i,
  /\bruff\s+(?:check|format)\b/i,
  /\bblack\s+\./i,
  /\bbundle\s+(?:exec|install)\b/i,
  /\bcomposer\s+(?:install|test)\b/i,
  /\bmix\s+(?:test|compile|format)\b/i,
];

/** Stack, tool and tracker names. A pack may use the ones its `stack` lists. */
export const STACK_NAMES: readonly string[] = [
  // Languages and runtimes
  "typescript",
  "javascript",
  "python",
  "ruby",
  "golang",
  "rust",
  "java",
  "kotlin",
  "swift",
  "php",
  "elixir",
  "scala",
  "dart",
  "csharp",
  "c#",
  "node.js",
  "nodejs",
  "deno",
  "bun",
  // Package managers and build tools
  "npm",
  "pnpm",
  "yarn",
  "pip",
  "poetry",
  "uv",
  "cargo",
  "maven",
  "gradle",
  "composer",
  "bundler",
  "webpack",
  "vite",
  "rollup",
  "esbuild",
  "turborepo",
  "nx",
  // Frameworks
  "react",
  "next.js",
  "nextjs",
  "vue",
  "nuxt",
  "svelte",
  "sveltekit",
  "angular",
  "astro",
  "remix",
  "fastify",
  "nestjs",
  "django",
  "flask",
  "fastapi",
  "ruby on rails",
  "laravel",
  "symfony",
  "phoenix",
  "flutter",
  "react native",
  "expo",
  "electron",
  "tailwind",
  "tailwindcss",
  "bootstrap",
  // Test, lint and format tools
  "jest",
  "vitest",
  "mocha",
  "playwright",
  "cypress",
  "pytest",
  "rspec",
  "junit",
  "eslint",
  "prettier",
  "biome",
  "ruff",
  "mypy",
  "rubocop",
  "clippy",
  // Data and infrastructure
  "postgres",
  "postgresql",
  "mysql",
  "sqlite",
  "mongodb",
  "redis",
  "prisma",
  "drizzle",
  "supabase",
  "firebase",
  "docker",
  "kubernetes",
  "terraform",
  "graphql",
  // Trackers and hosts
  "jira",
  "trello",
  "asana",
  "youtrack",
  "github issues",
  "gitlab issues",
  "bitbucket",
  "azure devops",
];

/**
 * Company and product names that belong in the project layer, not a pack,
 * each in the product's own casing, which is the only casing matched
 * (ADR 0086).
 */
export const PRODUCT_NAMES: readonly string[] = [
  "Google",
  "Microsoft",
  "Amazon",
  "AWS",
  "Azure",
  "GCP",
  "Apple",
  "Facebook",
  "Netflix",
  "Shopify",
  "Stripe",
  "PayPal",
  "Twilio",
  "Salesforce",
  "HubSpot",
  "Zendesk",
  "Intercom",
  "Slack",
  "Discord",
  "Notion",
  "Confluence",
  "Figma",
  "Miro",
  "Airtable",
  "Atlassian",
  "Vercel",
  "Netlify",
  "Heroku",
  "Cloudflare",
  "DigitalOcean",
  "Datadog",
  "Sentry",
  "New Relic",
  "PagerDuty",
  "Okta",
  "Auth0",
  "OpenAI",
  "Anthropic",
  "Mistral",
  "HuggingFace",
  "Hugging Face",
  "NVIDIA",
  "Oracle",
  "SAP",
  "IBM",
  "Adobe",
  "Uber",
  "Airbnb",
  "Spotify",
  "Twitter",
  "LinkedIn",
  "TikTok",
  "Snapchat",
  "Pinterest",
  "Reddit",
  "YouTube",
  "Instagram",
  "WhatsApp",
  "Telegram",
  "Dropbox",
  "Mailchimp",
  "SendGrid",
  "Mixpanel",
  "Amplitude",
  "Algolia",
  "Contentful",
  "WordPress",
  "WooCommerce",
  "Magento",
  "Squarespace",
  "Wix",
  "Webflow",
];

/**
 * Phrases that hold a product name but do not name the product, such as a
 * web metric; the product-name check skips them, ignoring case (ADR 0086).
 */
export const PRODUCT_NAME_PHRASES: readonly string[] = [
  "Largest Contentful Paint",
];

/** Secret-shaped strings. Each entry has a label used in the finding. */
export const SECRET_PATTERNS: readonly {
  readonly label: string;
  readonly pattern: RegExp;
}[] = [
  { label: "an AWS access key id", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  {
    label: "a GitHub token",
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/,
  },
  { label: "a GitLab token", pattern: /\bglpat-[A-Za-z0-9_-]{20,}\b/ },
  { label: "a Slack token", pattern: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/ },
  { label: "a Stripe live key", pattern: /\b[rs]k_live_[A-Za-z0-9]{16,}\b/ },
  {
    label: "an API secret key",
    pattern: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/,
  },
  {
    label: "a private key",
    pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  },
  {
    label: "a JSON Web Token",
    pattern:
      /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  },
  {
    label: "a secret assigned to a key, token or password",
    pattern:
      /\b[A-Za-z0-9_]*(?:api[_-]?key|secret|token|passw(?:or)?d)[A-Za-z0-9_]*["']?\s*[:=]\s*["'][^"'\s$<{]{16,}["']/i,
  },
];

/**
 * The label of the first of {@link SECRET_PATTERNS} that `line` matches, or
 * undefined when it looks like no secret. The validator and verify's facts
 * check both use it.
 */
export function secretIn(line: string): string | undefined {
  return SECRET_PATTERNS.find(({ pattern }) => pattern.test(line))?.label;
}

/** Script extensions that are Node. */
export const NODE_SCRIPTS: ReadonlySet<string> = new Set([
  ".js",
  ".mjs",
  ".cjs",
]);

/** Script extensions that are not Node, with the language names that count as naming them. */
export const NON_NODE_SCRIPTS: Readonly<Record<string, readonly string[]>> = {
  ".py": ["python"],
  ".sh": ["bash", "shell", "sh", "posix"],
  ".bash": ["bash", "shell"],
  ".zsh": ["zsh", "shell"],
  ".ps1": ["powershell"],
  ".rb": ["ruby"],
  ".pl": ["perl"],
  ".php": ["php"],
  ".go": ["go", "golang"],
  ".rs": ["rust"],
  ".lua": ["lua"],
  ".r": ["r"],
  ".swift": ["swift"],
  ".java": ["java"],
  ".kt": ["kotlin"],
  ".bat": ["batch", "cmd", "windows"],
  ".cmd": ["batch", "cmd", "windows"],
};

/** Extensions of files read as text for pattern checks. */
export const TEXT_EXTENSIONS = new Set([
  ".md",
  ".mdx",
  ".txt",
  ".json",
  ".yaml",
  ".yml",
  ".toml",
  ".mjs",
  ".js",
  ".cjs",
  ".ts",
  ".py",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".rb",
  ".env",
  ".ini",
  ".cfg",
  ".conf",
  "",
]);
