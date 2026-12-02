/**
 * Blue Shepherds — Centralized SEO Configuration
 * ==============================================
 *
 * Single source of truth for ALL SEO-related data:
 *  - Site identity (name, URL, description)
 *  - Social handles
 *  - Full attack catalog exposed as SEO data (90 attacks across 7 categories)
 *  - Category list with descriptions
 *  - FAQ entries for FAQ structured data
 *
 * The attack list is derived directly from the registry so it stays in
 * sync with whatever MAX_VISIBLE_ATTACKS the admin has configured.
 */

import { getVisibleAttacks, ATTACKS } from "@/data/attacks";

/** Production URL of the site. Used for canonical, sitemap, OG tags. */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://blue-shepherds.space-z.ai";

export const SEO = {
  name: "Blue Shepherds",
  shortName: "Blue Shepherds",
  tagline: "Cyber Attack Simulation Range",
  description:
    "Blue Shepherds is a cyber attack simulation range that walks SOC analysts, blue teams, and security learners through 90 live attack scenarios — phishing, identity compromise, ransomware, cloud intrusions, and more — with step-by-step detection, investigation, containment, and forensics phases.",
  shortDescription:
    "Walk through 90 live cyber attack simulations with step-by-step SOC detection, investigation, containment, and forensics.",
  url: SITE_URL,
  locale: "en_US",
  language: "en",
  themeColor: "#050a22",
  accentColor: "#f4c27a",
  keywords: [
    "cybersecurity",
    "SOC",
    "attack simulation",
    "blue team",
    "incident response",
    "phishing simulation",
    "ransomware simulation",
    "MITRE ATT&CK",
    "security operations center",
    "cyber defense",
    "threat detection",
    "digital forensics",
    "containment",
    "security training",
    "SOC analyst training",
    "cloud security",
    "identity security",
    "malware analysis",
    "threat hunting",
  ],
  authors: [{ name: "Blue Shepherds" }],
  creator: { name: "Blue Shepherds", url: SITE_URL },
  publisher: { name: "Blue Shepherds", url: SITE_URL },
  applicationName: "Blue Shepherds",
  category: "Cybersecurity Training",
  twitter: {
    card: "summary_large_image" as const,
    site: "@blueshepherds",
    creator: "@blueshepherds",
  },
} as const;

/**
 * The seven attack categories from the playbook with SEO-friendly descriptions.
 * These descriptions appear in structured data and the sitemap.
 *
 * IMPORTANT: The `name` field MUST match the `category` field used in each
 * attack file. The actual category names in use are:
 *   - Phishing & Email
 *   - Identity & Credentials
 *   - Active Directory & Kerberos
 *   - Endpoint Security
 *   - Network & Lateral Movement
 *   - Web & Application
 *   - Cloud & SaaS
 */
export const CATEGORIES: { slug: string; name: string; description: string }[] = [
  {
    slug: "phishing-and-email",
    name: "Phishing & Email",
    description:
      "Credential phishing, spear phishing, whaling, BEC, smishing, vishing, quishing, and OAuth consent phishing simulations that show how attackers manipulate humans into giving up access.",
  },
  {
    slug: "identity-and-credentials",
    name: "Identity & Credentials",
    description:
      "Password spraying, brute force, MFA fatigue, credential stuffing, session hijacking, and service account compromise simulations targeting authentication systems.",
  },
  {
    slug: "active-directory-and-kerberos",
    name: "Active Directory & Kerberos",
    description:
      "Kerberoasting, golden ticket, silver ticket, pass-the-hash, pass-the-ticket, AS-REP roasting, DCSync, LDAP reconnaissance, and credential dumping against Windows domains.",
  },
  {
    slug: "endpoint-security",
    name: "Endpoint Security",
    description:
      "Ransomware, infostealers, RATs, banking trojans, cryptominers, wipers, rootkits, worms, fileless malware, and LOLBin abuse simulations.",
  },
  {
    slug: "network-and-lateral-movement",
    name: "Network & Lateral Movement",
    description:
      "SMB/RDP/WMI lateral movement, C2 beaconing, DNS tunnelling, domain fronting, port scanning, ARP/DHCP spoofing, DNS cache poisoning, VPN compromise, and SSH tunnelling.",
  },
  {
    slug: "web-and-application",
    name: "Web & Application",
    description:
      "SQL injection, blind SQL injection, XSS, CSRF, SSRF, XXE, insecure deserialization, path traversal, RFI, web shell upload, JWT manipulation, and auth bypass.",
  },
  {
    slug: "cloud-and-saas",
    name: "Cloud & SaaS",
    description:
      "Storage bucket exposure, IAM key compromise, cloud privilege escalation, container escape, serverless abuse, OAuth app abuse, SaaS token theft, and cloud logging tamper.",
  },
];

/** Total attack count (visible + hidden) used in sitemap and structured data. */
export const TOTAL_ATTACKS = ATTACKS.length;

/**
 * Get the visible attack count at request time.
 * Use this in route handlers and generateMetadata.
 */
export function getVisibleCount(): number {
  return getVisibleAttacks(new Date()).length;
}

/**
 * Get SEO-friendly attack entries at request time.
 * Each entry has the data search engines need to understand the page
 * even though the actual content renders inside an iframe.
 *
 * IMPORTANT: Call this inside request-scoped code (route handlers,
 * generateMetadata), NOT at module level. The result depends on the
 * current date and the publishing config.
 */
export function getAttackEntries() {
  return getVisibleAttacks(new Date()).map((a) => ({
    slug: a.slug,
    playbookId: a.playbookId,
    name: a.name,
    tagline: a.tagline,
    category: a.category,
    severity: a.severity,
    tactics: a.tactics,
    description: a.whatItLooksLike,
    url: `${SITE_URL}/attacks/${a.slug}`,
  }));
}

/** FAQ entries used for FAQ structured data. */
export const FAQS: { question: string; answer: string }[] = [
  {
    question: "What is Blue Shepherds?",
    answer:
      "Blue Shepherds is a cyber attack simulation range that walks SOC analysts, blue teams, and security learners through 90 live attack scenarios. Each simulation includes a briefing, live attack timeline, detection, investigation, containment, forensics, and defense phases.",
  },
  {
    question: "How many attack simulations does Blue Shepherds include?",
    answer:
      "Blue Shepherds includes 90 attack simulations across seven categories: Phishing & Email, Identity & Credentials, Active Directory & Kerberos, Endpoint Security, Network & Lateral Movement, Web & Application, and Cloud & SaaS.",
  },
  {
    question: "Who should use Blue Shepherds?",
    answer:
      "Blue Shepherds is built for SOC analysts (L1/L2/L3), blue team operators, incident responders, security engineers, threat hunters, and anyone preparing for a career in cyber defense. Each simulation is mapped to MITRE ATT&CK tactics so it doubles as hands-on training for certifications like CompTIA CySA+, BTL1, and GIAC.",
  },
  {
    question: "Does Blue Shepherds require installation or credentials?",
    answer:
      "No. Blue Shepherds runs entirely in the browser. You open a simulation, watch the live attack unfold step-by-step, then walk through detection, investigation, containment, and forensics phases — no real infrastructure, accounts, or environments are required.",
  },
  {
    question: "What attack categories are covered?",
    answer:
      "Blue Shepherds covers Phishing & Email, Identity & Credentials, Active Directory & Kerberos, Endpoint Security, Network & Lateral Movement, Web & Application, and Cloud & SaaS attacks — including ransomware, infostealers, golden ticket, Kerberoasting, SQL injection, SSRF, OAuth consent phishing, MFA fatigue, and many more.",
  },
  {
    question: "Is Blue Shepherds free to use?",
    answer:
      "Blue Shepherds is a publicly accessible training range. Open the catalog, pick an attack, and start a simulation — no signup is required to browse or run any of the scenarios.",
  },
  {
    question: "How is Blue Shepherds different from a SOC range like LetsDefend or CyberDefenders?",
    answer:
      "Blue Shepherds is fully browser-based and entirely static — no virtual machines, no VPN, no ticket queue to babysit. Every simulation walks through the same seven phases (briefing, live attack, detection, investigation, containment, forensics, defense), so it works as both a learning path for new analysts and a reference library for senior blue teamers looking up a specific technique.",
  },
  {
    question: "Are the simulations mapped to MITRE ATT&CK?",
    answer:
      "Yes. Every attack lists its MITRE ATT&CK Enterprise tactics (e.g., Initial Access, Credential Access, Lateral Movement, Impact) on its dedicated page at /attacks/<slug>, and the catalog groups simulations by the seven attack categories so you can drill down into a specific tactic family.",
  },
];
