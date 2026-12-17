#!/usr/bin/env node
/**
 * Generates the profile-derived website outputs from profile.json and checks
 * that the static HTML and machine-readable files remain in sync.
 */

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT_DIR = path.resolve(__dirname, "..");
const PROFILE_PATH = path.join(ROOT_DIR, "profile.json");
const HTML_PATH = path.join(ROOT_DIR, "index.html");
const SITEMAP_PATH = path.join(ROOT_DIR, "sitemap.xml");
const LLMS_PATH = path.join(ROOT_DIR, "llms.txt");
const LLMS_FULL_PATH = path.join(ROOT_DIR, "llms-full.txt");
const BASE_URL = "https://m-lally.github.io/";
const EXPERIENCE_START = "<!-- PROFILE_EXPERIENCE_START -->";
const EXPERIENCE_END = "<!-- PROFILE_EXPERIENCE_END -->";

const CONTENT_PATHS = [
  "index.html",
  "index.css",
  "index.js",
  "profile.json",
  "llms.txt",
  "llms-full.txt",
  "robots.txt",
  "sitemap.xml"
];

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];

const ROLE_ICONS = {
  PayStacks: [
    "fas fa-rocket",
    "fas fa-layer-group",
    "fas fa-shield-alt",
    "fas fa-tachometer-alt",
    "fas fa-vial",
    "fas fa-robot",
    "fas fa-cogs"
  ],
  "Virgin Atlantic": [
    "fas fa-brain",
    "fas fa-server",
    "fas fa-vial",
    "fas fa-lock",
    "fas fa-chart-line",
    "fas fa-sliders-h",
    "fas fa-vial"
  ],
  Codeium: [
    "fas fa-rocket",
    "fas fa-layer-group",
    "fas fa-shield-alt",
    "fas fa-tachometer-alt",
    "fas fa-vial",
    "fas fa-tachometer-alt"
  ],
  Shell: [
    "fas fa-project-diagram",
    "fas fa-credit-card",
    "fas fa-anchor",
    "fas fa-chart-line",
    "fas fa-graduation-cap",
    "fas fa-rocket",
    "fas fa-anchor"
  ],
  "Studio Rotate": [
    "fas fa-sitemap",
    "fas fa-cloud",
    "fas fa-people-carry",
    "fas fa-chart-column",
    "fas fa-trophy",
    "fas fa-anchor"
  ],
  Sainsburys: [
    "fas fa-code-branch",
    "fas fa-tachometer-alt",
    "fas fa-shield-alt",
    "fas fa-toolbox",
    "fas fa-users",
    "fas fa-database"
  ],
  "KFC Europe": [
    "fas fa-link",
    "fas fa-shield-alt",
    "fas fa-database",
    "fas fa-route",
    "fas fa-graduation-cap",
    "fas fa-tachometer-alt",
    "fas fa-route"
  ],
  Preqin: [
    "fas fa-desktop",
    "fas fa-scroll",
    "fas fa-tachometer-alt",
    "fas fa-vial",
    "fas fa-graduation-cap",
    "fas fa-search"
  ],
  MelodyVR: [
    "fas fa-layer-group",
    "fas fa-drafting-compass",
    "fas fa-database",
    "fas fa-sync-alt",
    "fas fa-chart-line",
    "fas fa-vial"
  ],
  "Big Clever Learning": [
    "fas fa-cubes",
    "fas fa-database",
    "fas fa-credit-card",
    "fas fa-vial",
    "fas fa-truck",
    "fas fa-chart-line"
  ],
  FutureBrand: [
    "fas fa-key",
    "fas fa-puzzle-piece",
    "fas fa-check-double",
    "fas fa-arrow-right",
    "fas fa-users",
    "fas fa-database"
  ],
  "Purple Bridge Publishing": [
    "fas fa-network-wired",
    "fas fa-sitemap",
    "fas fa-vial",
    "fas fa-truck",
    "fas fa-graduation-cap",
    "fas fa-database"
  ],
  "MediaCode London": [
    "fas fa-code",
    "fas fa-clipboard-list",
    "fas fa-tachometer-alt",
    "fas fa-heartbeat",
    "fas fa-graduation-cap",
    "fas fa-database"
  ],
  Orange: [
    "fas fa-plug",
    "fas fa-sliders-h",
    "fas fa-exchange-alt",
    "fas fa-database",
    "fas fa-graduation-cap",
    "fas fa-heartbeat"
  ],
  HSBC: [
    "fas fa-lock",
    "fas fa-balance-scale",
    "fas fa-users-cog",
    "fas fa-heartbeat",
    "fas fa-code",
    "fas fa-database"
  ],
  "Next Ltd": [
    "fas fa-credit-card",
    "fas fa-pencil-ruler",
    "fas fa-lock",
    "fas fa-life-ring",
    "fas fa-graduation-cap",
    "fas fa-database"
  ]
};

function readProfile() {
  return JSON.parse(fs.readFileSync(PROFILE_PATH, "utf8"));
}

function isIsoDate(value) {
  return /^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(value);
}

function paddedDate(value) {
  return value.length === 4 ? `${value}-01` : value;
}

function formatMonth(value) {
  if (value.length === 4) return value;
  const [year, month] = value.split("-");
  return `${MONTHS[Number(month) - 1]} ${year}`;
}

function formatPeriod(entry) {
  return `${formatMonth(entry.startDate)} - ${
    entry.endDate ? formatMonth(entry.endDate) : "Present"
  }`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function slugify(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function wrapText(text, width = 68) {
  const words = text.split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= width) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function iconFor(company, index) {
  const key =
    company === "Shell Global Energy"
      ? "Shell"
      : company === "Sainsbury's Digital"
        ? "Sainsburys"
        : company;
  const icons = ROLE_ICONS[key] || [];
  return icons[index] || "fas fa-check";
}

function renderExperienceHtml(profile) {
  return profile.experience
    .map((entry) => {
      const companyId = `company-${slugify(entry.company)}`;
      const roleBlocks = entry.roles
        .map((role) => {
          const techTags = role.techStack
            .map((tech) => `                  <li class="tech-tag">${escapeHtml(tech)}</li>`)
            .join("\n");
          const badges = role.employmentType
            ? `\n                <span class="contract-badge">${escapeHtml(role.employmentType)}</span>`
            : "";
          const highlights = role.highlights
            .map((highlight, index) => {
              const lines = wrapText(highlight)
                .map((line) => `                        ${escapeHtml(line)}`)
                .join("\n");
              return `                    <li>
                      <i class="${iconFor(entry.company, index)}" aria-hidden="true"></i>
                      <span>
${lines}
                      </span>
                    </li>`;
            })
            .join("\n");
          return `              <div class="job-wrapper">
                <h4 class="role-title experience-title">${escapeHtml(role.title)}</h4>${badges}
                <ul class="tech-stack" aria-label="Technology stack">
${techTags}
                </ul>
                <div class="company-description">
                  <ul class="job-bullets">
${highlights}
                  </ul>
                </div>
              </div>`;
        })
        .join("\n");
      const endTime = entry.endDate
        ? `<time datetime="${entry.endDate}">${formatMonth(entry.endDate)}</time>`
        : "Present";
      return `            <article class="experience-entry" aria-labelledby="${companyId}">
              <header class="company-wrapper">
                <h3 class="experience-title" id="${companyId}">${escapeHtml(entry.company)}</h3>
                <p class="time">
                  <span>
                    <time datetime="${entry.startDate}">${formatMonth(entry.startDate)}</time>
                    - ${endTime}
                  </span>
                </p>
              </header>
${roleBlocks}
            </article>`;
    })
    .join("\n\n");
}

function uniqueValues(values) {
  return [...new Set(values)];
}

function allSkills(profile) {
  return Object.values(profile.skills).flat();
}

function buildJsonLd(profile, lastModified) {
  const personId = `${BASE_URL}#person`;
  const pageId = `${BASE_URL}#webpage`;
  const websiteId = `${BASE_URL}#website`;
  const imageId = `${BASE_URL}#avatar`;
  const qualification = profile.qualifications[0];
  const currentYear = Number(lastModified.slice(0, 4));

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        "@id": personId,
        name: profile.name,
        givenName: profile.name.split(" ")[0],
        familyName: profile.name.split(" ").slice(1).join(" "),
        jobTitle: profile.jobTitle,
        description: profile.summary,
        url: profile.contact.website,
        image: { "@id": imageId },
        email: `mailto:${profile.contact.email}`,
        sameAs: [profile.contact.github, profile.contact.linkedin],
        knowsAbout: uniqueValues([
          ...profile.specialisms,
          ...profile.coreTechnologies,
          ...allSkills(profile)
        ]),
        address: {
          "@type": "PostalAddress",
          addressCountry: profile.location.countryCode
        },
        hasOccupation: {
          "@type": "Occupation",
          name: profile.jobTitle,
          occupationalCategory: "Software Engineering",
          skills: profile.coreTechnologies.join(", ")
        },
        alumniOf: {
          "@type": "CollegeOrUniversity",
          name: qualification.awardingBody,
          url: qualification.institutionUrl,
          sameAs: qualification.institutionUrl
        },
        hasCredential: profile.qualifications.map((item) => ({
          "@type": "EducationalOccupationalCredential",
          credentialCategory: item.credentialCategory,
          name: item.name,
          educationalLevel: item.educationalLevel,
          recognizedBy: {
            "@type": "Organization",
            name: item.awardingBody,
            url: item.institutionUrl,
            sameAs: item.institutionUrl
          },
          dateCreated: item.year
        })),
        contactPoint: [
          {
            "@type": "ContactPoint",
            contactType: "professional",
            email: profile.contact.email,
            availableLanguage: ["English"]
          },
          {
            "@type": "ContactPoint",
            contactType: "booking",
            url: profile.contact.booking,
            availableLanguage: ["English"]
          }
        ],
        knowsLanguage: [{ "@type": "Language", name: "English" }],
        nationality: { "@type": "Country", name: profile.location.country },
        seeks: {
          "@type": "Demand",
          name: profile.currentInterests.roles.join(", "),
          description: profile.currentInterests.summary
        },
        mainEntityOfPage: { "@id": pageId },
        homeLocation: {
          "@type": "Place",
          address: {
            "@type": "PostalAddress",
            addressCountry: profile.location.countryCode
          }
        },
        workLocation: {
          "@type": "Place",
          address: {
            "@type": "PostalAddress",
            addressCountry: profile.location.countryCode
          }
        },
        worksFor: profile.experience.flatMap((entry) =>
          entry.roles.map((role) => {
            const item = {
              "@type": "EmployeeRole",
              roleName: role.title,
              startDate: entry.startDate,
              worksFor: {
                "@type": "Organization",
                name: entry.company
              },
              keywords: role.techStack,
              description: role.highlights.join(" ")
            };
            if (entry.endDate) item.endDate = entry.endDate;
            return item;
          })
        )
      },
      {
        "@type": "ProfilePage",
        "@id": pageId,
        url: BASE_URL,
        name: `${profile.name} — ${profile.jobTitle}`,
        description: profile.summary,
        inLanguage: "en-GB",
        isPartOf: { "@id": websiteId },
        about: { "@id": personId },
        mainEntity: { "@id": personId },
        dateModified: lastModified,
        breadcrumb: { "@id": `${BASE_URL}#breadcrumb` },
        hasPart: [
          { name: "Experience", url: `${BASE_URL}#experience` },
          { name: "Qualifications", url: `${BASE_URL}#qualifications-title` },
          {
            name: "Technical Skills & Engineering Expertise",
            url: `${BASE_URL}#tech-title`
          },
          { name: "AI Engineering", url: `${BASE_URL}#ai-title` },
          {
            name: "Currently interested in",
            url: `${BASE_URL}#interests-title`
          },
          { name: "What I build", url: `${BASE_URL}#build-title` },
          {
            name: "Engineering profile",
            url: `${BASE_URL}#profile-title`
          }
        ].map((item) => ({ "@type": "WebPageElement", ...item })),
        primaryImageOfPage: { "@id": imageId },
        author: { "@id": personId },
        copyrightHolder: { "@id": personId },
        isAccessibleForFree: true,
        keywords:
          "Marc Lally, Senior Full Stack / Platform Engineer, TypeScript, Node.js, React, AWS, distributed systems, AI engineering, payments, security, UK"
      },
      {
        "@type": "WebSite",
        "@id": websiteId,
        name: `${profile.name} — ${profile.jobTitle}`,
        alternateName: `${profile.name} CV`,
        url: BASE_URL,
        description: profile.summary,
        inLanguage: "en-GB",
        publisher: { "@id": personId },
        copyrightHolder: { "@id": personId },
        copyrightYear: currentYear
      },
      {
        "@type": "ImageObject",
        "@id": imageId,
        url: `${BASE_URL}avatar.jpg`,
        contentUrl: `${BASE_URL}avatar.jpg`,
        width: 350,
        height: 350,
        caption: `${profile.name} — ${profile.jobTitle}`,
        encodingFormat: "image/jpeg"
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${BASE_URL}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: BASE_URL
          }
        ]
      }
    ]
  };
}

function renderJsonLdScript(profile, lastModified) {
  const json = JSON.stringify(buildJsonLd(profile, lastModified), null, 2);
  const indented = json
    .split("\n")
    .map((line) => `      ${line}`)
    .join("\n");
  return `    <script type="application/ld+json">\n${indented}\n    </script>`;
}

function renderLlmsTxt(profile) {
  const lines = [
    `# ${profile.name} — ${profile.jobTitle}`,
    "",
    `> ${profile.summary}`,
    "",
    "## Profile",
    "",
    `- Name: ${profile.name}`,
    `- Role: ${profile.jobTitle}`,
    `- Location: ${profile.location.country} — ${profile.location.workPreference}`,
    `- Website: ${profile.contact.website}`,
    `- CV (PDF): ${profile.contact.cv}`,
    `- Full readable profile: ${BASE_URL}llms-full.txt`,
    `- Machine-readable JSON: ${BASE_URL}profile.json`,
    `- GitHub: ${profile.contact.github}`,
    `- LinkedIn: ${profile.contact.linkedin}`,
    `- Email: ${profile.contact.email}`,
    `- Booking: ${profile.contact.booking}`,
    "",
    "## Core technologies",
    "",
    profile.coreTechnologies.join(", "),
    "",
    "## Engineering specialisms",
    "",
    ...profile.specialisms.map((item) => `- ${item}`),
    "",
    "## Currently interested in",
    "",
    profile.currentInterests.summary,
    "",
    ...profile.currentInterests.areas.map((item) => `- Interest area: ${item}`),
    ...profile.currentInterests.roles.map((item) => `- Role: ${item}`),
    "",
    "## Qualifications",
    "",
    ...profile.qualifications.map(
      (item) => `- ${item.name} — ${item.awardingBody}, ${item.year}`
    ),
    "",
    "## Experience",
    "",
    ...profile.experience.flatMap((entry) =>
      entry.roles.map(
        (role) => `- ${entry.company} — ${role.title} (${formatPeriod(entry)})`
      )
    ),
    "",
    "## Links",
    "",
    `- Website: ${profile.contact.website}`,
    `- CV PDF: ${profile.contact.cv}`,
    `- Full profile: ${BASE_URL}llms-full.txt`,
    `- Structured JSON profile: ${BASE_URL}profile.json`
  ];
  return `${lines.join("\n")}\n`;
}

function renderLlmsFull(profile) {
  const lines = [
    `# ${profile.name} — ${profile.jobTitle}`,
    "",
    `> ${profile.summary}`,
    "",
    "## Contact",
    "",
    `- Email: ${profile.contact.email}`,
    `- Website: ${profile.contact.website}`,
    `- CV (PDF): ${profile.contact.cv}`,
    `- GitHub: ${profile.contact.github}`,
    `- LinkedIn: ${profile.contact.linkedin}`,
    `- Booking: ${profile.contact.booking}`,
    `- Location: ${profile.location.country} — ${profile.location.workPreference}`,
    "",
    "## Core technologies",
    "",
    profile.coreTechnologies.join(", "),
    "",
    "## Engineering specialisms",
    "",
    ...profile.specialisms.map((item) => `- ${item}`),
    "",
    "## What I build",
    "",
    ...profile.whatIBuild.flatMap((item) => [
      `### ${item.title}`,
      "",
      item.description,
      ""
    ]),
    "## Qualifications",
    "",
    ...profile.qualifications.map(
      (item) => `- **${item.name}** — ${item.awardingBody}, ${item.year}`
    ),
    "",
    "## Technical skills and engineering expertise",
    ""
  ];

  for (const [category, items] of Object.entries(profile.skills)) {
    lines.push(`- **${category}**: ${items.join(", ")}`);
  }
  lines.push("");

  lines.push("## Engineering profile", "", ...profile.engineeringProfile, "");
  lines.push("## Leadership", "", ...profile.leadership, "");
  lines.push(
    "## AI Engineering",
    "",
    profile.aiEngineering.lede,
    "",
    ...profile.aiEngineering.paragraphs.flatMap((paragraph) => [paragraph, ""]),
    ...profile.aiEngineering.capabilities.map((item) => `- ${item}`),
    ""
  );

  lines.push("## Experience", "");
  for (const entry of profile.experience) {
    lines.push(`### ${entry.company} — ${formatPeriod(entry)}`, "");
    for (const role of entry.roles) {
      lines.push(`**${role.title}**`, "");
      if (role.employmentType) {
        lines.push(`Employment type: ${role.employmentType}`, "");
      }
      lines.push(`Tech: ${role.techStack.join(", ")}`, "");
      lines.push(...role.highlights.map((item) => `- ${item}`), "");
    }
  }

  lines.push(
    "## Currently interested in",
    "",
    profile.currentInterests.summary,
    "",
    ...profile.currentInterests.areas.map((item) => `- Interest area: ${item}`),
    ...profile.currentInterests.roles.map((item) => `- Role: ${item}`),
    `- Location: ${profile.currentInterests.location}`,
    "",
    "## Links",
    "",
    `- Website: ${profile.contact.website}`,
    `- CV PDF: ${profile.contact.cv}`,
    `- Full readable profile: ${BASE_URL}llms-full.txt`,
    `- Structured JSON profile: ${BASE_URL}profile.json`,
    `- llms.txt: ${BASE_URL}llms.txt`
  );
  return `${lines.join("\n")}\n`;
}

function getGitDate(paths) {
  try {
    const output = execFileSync(
      "git",
      ["log", "-1", "--format=%cs", "--", ...paths],
      { cwd: ROOT_DIR, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    ).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(output) ? output : null;
  } catch {
    return null;
  }
}

function resolveLastModified() {
  if (process.env.SITE_LAST_MODIFIED) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(process.env.SITE_LAST_MODIFIED)) {
      throw new Error("SITE_LAST_MODIFIED must use YYYY-MM-DD.");
    }
    return process.env.SITE_LAST_MODIFIED;
  }
  if (process.env.SOURCE_DATE_EPOCH) {
    const date = new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000);
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString().slice(0, 10);
    }
  }
  return (
    getGitDate(CONTENT_PATHS) ||
    getGitDate(["profile.json"]) ||
    new Date().toISOString().slice(0, 10)
  );
}

function replaceExperienceBlock(html, profile) {
  const start = html.indexOf(EXPERIENCE_START);
  const end = html.indexOf(EXPERIENCE_END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(
      "index.html must contain PROFILE_EXPERIENCE_START and PROFILE_EXPERIENCE_END markers."
    );
  }
  const before = html.slice(0, start + EXPERIENCE_START.length);
  const after = html.slice(end);
  return `${before}\n${renderExperienceHtml(profile)}\n            ${after}`;
}

function replaceJsonLd(html, profile, lastModified) {
  const pattern = /[ ]{4}<script type="application\/ld\+json">[\s\S]*?[ ]{4}<\/script>/;
  if (!pattern.test(html)) {
    throw new Error("index.html must contain a JSON-LD script block.");
  }
  return html.replace(pattern, renderJsonLdScript(profile, lastModified));
}

function replaceMetaDates(html, lastModified) {
  let updated = html.replace(
    /(<meta\s+name="dcterms\.modified"\s+content=")[^"]+(")/,
    `$1${lastModified}$2`
  );
  updated = updated.replace(
    /(<meta\s+property="og:updated_time"\s+content=")[^"]+(")/,
    `$1${lastModified}T00:00:00+00:00$2`
  );
  if (
    updated.includes('name="dcterms.modified"') &&
    !updated.includes(`name="dcterms.modified"\n      content="${lastModified}"`) &&
    !updated.includes(`name="dcterms.modified" content="${lastModified}"`)
  ) {
    throw new Error("Failed to update dcterms.modified metadata.");
  }
  return updated;
}

function replaceSitemapDates(sitemap, lastModified, cvLastModified) {
  let updated = sitemap.replace(
    /(<loc>https:\/\/m-lally\.github\.io\/<\/loc>\s*<lastmod>)[^<]+(<\/lastmod>)/,
    `$1${lastModified}$2`
  );
  updated = updated.replace(
    /(<loc>https:\/\/m-lally\.github\.io\/cv\/cv\.pdf<\/loc>\s*<lastmod>)[^<]+(<\/lastmod>)/,
    `$1${cvLastModified}$2`
  );
  return updated;
}

function validateProfile(profile) {
  const requiredFields = [
    "name",
    "jobTitle",
    "summary",
    "location",
    "contact",
    "coreTechnologies",
    "specialisms",
    "currentInterests",
    "whatIBuild",
    "skills",
    "qualifications",
    "engineeringProfile",
    "leadership",
    "aiEngineering",
    "experience"
  ];
  for (const field of requiredFields) {
    if (profile[field] === undefined || profile[field] === null) {
      throw new Error(`profile.json is missing required field: ${field}`);
    }
  }

  if (profile.experience.length !== 16) {
    throw new Error(
      `Expected all 16 employers in profile.json; found ${profile.experience.length}.`
    );
  }

  const seenCompanies = new Set();
  for (let index = 0; index < profile.experience.length; index += 1) {
    const entry = profile.experience[index];
    if (!entry.company || seenCompanies.has(entry.company)) {
      throw new Error(`Missing or duplicate employer at index ${index}.`);
    }
    seenCompanies.add(entry.company);
    if (!isIsoDate(entry.startDate)) {
      throw new Error(`${entry.company} has invalid startDate: ${entry.startDate}`);
    }
    if (entry.endDate !== null && !isIsoDate(entry.endDate)) {
      throw new Error(`${entry.company} has invalid endDate: ${entry.endDate}`);
    }
    if (
      entry.endDate === null &&
      (index !== 0 || !entry.roles[0]?.title)
    ) {
      throw new Error("Only the first, current role may have endDate: null.");
    }
    if (
      entry.endDate !== null &&
      paddedDate(entry.endDate) <= paddedDate(entry.startDate)
    ) {
      throw new Error(`${entry.company} endDate must be after startDate.`);
    }
    if (index > 0) {
      const previous = profile.experience[index - 1];
      if (paddedDate(entry.startDate) > paddedDate(previous.startDate)) {
        throw new Error("Experience must be in reverse chronological order.");
      }
    }
    if (!Array.isArray(entry.roles) || entry.roles.length === 0) {
      throw new Error(`${entry.company} must have at least one role.`);
    }
    for (const role of entry.roles) {
      if (!role.title) throw new Error(`${entry.company} role missing title.`);
      if (!Array.isArray(role.techStack) || role.techStack.length === 0) {
        throw new Error(`${entry.company} role must retain its technology stack.`);
      }
      if (!Array.isArray(role.highlights) || role.highlights.length < 6) {
        throw new Error(
          `${entry.company} must retain all six achievement bullets.`
        );
      }
      if (role.techStack.some((tech) => !tech.trim())) {
        throw new Error(`${entry.company} has an empty technology entry.`);
      }
      if (role.highlights.some((highlight) => !highlight.trim())) {
        throw new Error(`${entry.company} has an empty achievement bullet.`);
      }
    }
  }

  const forbiddenTerminology = [
    "React.js",
    "Fullstack",
    "Fullstack Engineer",
    "Front End Engineer",
    "Back End Engineer",
    "OAuth2",
    "Dataloader",
    "PostgreSQL/MongoDB",
    "GraphQL/DynamoDB",
    "Pydantic AI",
    "Vanilla JS"
  ];
  const serialized = JSON.stringify(profile);
  for (const term of forbiddenTerminology) {
    if (serialized.includes(term)) {
      throw new Error(`profile.json contains non-standard terminology: ${term}`);
    }
  }
  if (serialized.replaceAll("OpenAI Agents SDK", "").includes("Agents SDK")) {
    throw new Error(
      "profile.json must use the official product name OpenAI Agents SDK."
    );
  }

  for (const [category, items] of Object.entries(profile.skills)) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error(`Skill category ${category} is empty.`);
    }
    const duplicate = items.find(
      (item, index) => items.indexOf(item) !== index
    );
    if (duplicate) {
      throw new Error(`Duplicate skill ${duplicate} in ${category}.`);
    }
  }

  if (
    !profile.currentInterests ||
    !Array.isArray(profile.currentInterests.areas) ||
    !profile.currentInterests.areas.some((item) => /peer-to-peer/i.test(item))
  ) {
    throw new Error(
      "Current interests must explicitly include peer-to-peer networking."
    );
  }
  const establishedSkills = [
    ...profile.specialisms,
    ...profile.coreTechnologies,
    ...Object.values(profile.skills).flat()
  ];
  if (establishedSkills.some((item) => /peer-to-peer/i.test(item))) {
    throw new Error(
      "Peer-to-peer networking must remain a current interest, not an established skill."
    );
  }
  if (!/peer-to-peer/i.test(profile.currentInterests.summary)) {
    throw new Error("Current interests summary must mention peer-to-peer networking.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.contact.email)) {
    throw new Error("Contact email is invalid.");
  }
  if (!profile.contact.cv.endsWith("/cv/cv.pdf")) {
    throw new Error("CV link must continue to point to /cv/cv.pdf.");
  }
  return true;
}

function buildOutputs() {
  const profile = readProfile();
  validateProfile(profile);
  const lastModified = resolveLastModified();
  const cvLastModified = getGitDate(["cv/cv.pdf"]) || lastModified;

  const html = fs.readFileSync(HTML_PATH, "utf8");
  let updatedHtml = replaceExperienceBlock(html, profile);
  updatedHtml = replaceJsonLd(updatedHtml, profile, lastModified);
  updatedHtml = replaceMetaDates(updatedHtml, lastModified);

  const sitemap = fs.readFileSync(SITEMAP_PATH, "utf8");
  const updatedSitemap = replaceSitemapDates(sitemap, lastModified, cvLastModified);

  return {
    profile,
    lastModified,
    files: {
      [LLMS_PATH]: renderLlmsTxt(profile),
      [LLMS_FULL_PATH]: renderLlmsFull(profile),
      [HTML_PATH]: updatedHtml,
      [SITEMAP_PATH]: updatedSitemap
    }
  };
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const { files, lastModified } = buildOutputs();
  const outOfSync = [];

  for (const [filePath, content] of Object.entries(files)) {
    const current = fs.readFileSync(filePath, "utf8");
    if (current !== content) {
      if (checkOnly) {
        outOfSync.push(path.relative(ROOT_DIR, filePath));
      } else {
        fs.writeFileSync(filePath, content, "utf8");
        console.log(`Updated ${path.relative(ROOT_DIR, filePath)}`);
      }
    }
  }

  if (checkOnly) {
    if (outOfSync.length > 0) {
      console.error(
        `Profile-derived files are out of sync with profile.json: ${outOfSync.join(", ")}. Run npm run sync-profile.`
      );
      process.exit(1);
    }
    console.log(`Profile outputs are in sync (last modified ${lastModified}).`);
  } else {
    console.log(`Profile outputs synced (last modified ${lastModified}).`);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  buildJsonLd,
  buildOutputs,
  formatMonth,
  formatPeriod,
  renderExperienceHtml,
  renderJsonLdScript,
  renderLlmsFull,
  renderLlmsTxt,
  validateProfile
};
