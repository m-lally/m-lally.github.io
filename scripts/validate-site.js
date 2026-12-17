#!/usr/bin/env node
/**
 * Validates the static website, profile data, structured data and generated
 * AI-readable outputs. Uses only Node's standard library so it can run in any
 * environment without additional dependencies.
 */

const fs = require("node:fs");
const path = require("node:path");
const {
  buildOutputs,
  formatMonth,
  validateProfile
} = require("./sync-profile.js");

const ROOT_DIR = path.resolve(__dirname, "..");
const BASE_URL = "https://m-lally.github.io/";
const EXPECTED_CV_HREF = "cv/cv.pdf?v=20260330-5";
const REQUIRED_GRAPH_TYPES = [
  "Person",
  "ProfilePage",
  "WebSite",
  "ImageObject",
  "BreadcrumbList"
];

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), "utf8");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function decodeHtml(value) {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) =>
      String.fromCodePoint(Number.parseInt(dec, 10))
    )
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function stripTags(value) {
  return decodeHtml(
    String(value)
      .replace(/<i\b[^>]*aria-hidden="true"[^>]*>\s*<\/i>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  );
}

function normalize(value) {
  return stripTags(value).replace(/\s+/g, " ").trim();
}

function parseAttributes(tag) {
  const attributes = {};
  const pattern = /([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"/g;
  let match;
  while ((match = pattern.exec(tag)) !== null) {
    attributes[match[1].toLowerCase()] = decodeHtml(match[2]);
  }
  return attributes;
}

function parseMeta(html) {
  const meta = { byName: {}, byProperty: {}, byHttpEquiv: {}, all: [] };
  const pattern = /<meta\b[^>]*>/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const attributes = parseAttributes(match[0]);
    meta.all.push(attributes);
    if (attributes.name) {
      assert(
        !(attributes.name in meta.byName),
        `Duplicate meta name="${attributes.name}".`
      );
      meta.byName[attributes.name] = attributes.content || "";
    }
    if (attributes.property) {
      assert(
        !(attributes.property in meta.byProperty),
        `Duplicate meta property="${attributes.property}".`
      );
      meta.byProperty[attributes.property] = attributes.content || "";
    }
    if (attributes["http-equiv"]) {
      meta.byHttpEquiv[attributes["http-equiv"]] =
        attributes.content || "";
    }
  }
  return meta;
}

function parseLinks(html) {
  const links = [];
  const pattern = /<link\b[^>]*>/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    links.push(parseAttributes(match[0]));
  }
  return links;
}

function getTitle(html) {
  const match = html.match(/<title>([\s\S]*?)<\/title>/i);
  assert(match, "index.html must contain a <title>.");
  return normalize(match[1]);
}

function parseJsonLd(html) {
  const blocks = [...html.matchAll(
    /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi
  )];
  assert(blocks.length === 1, "Expected exactly one JSON-LD script block.");
  let data;
  try {
    data = JSON.parse(blocks[0][1]);
  } catch (error) {
    throw new Error(`JSON-LD is not valid JSON: ${error.message}`);
  }
  assert(data["@context"] === "https://schema.org", "JSON-LD context must be https://schema.org.");
  assert(Array.isArray(data["@graph"]), "JSON-LD must use an @graph array.");
  return data;
}

function validateMetadata(html, profile, jsonLd) {
  const title = getTitle(html);
  const expectedTitle = `${profile.name} — ${profile.jobTitle}`;
  assert(title === expectedTitle, `Unexpected title: ${title}`);

  const meta = parseMeta(html);
  const links = parseLinks(html);

  assert(
    meta.byName.description === profile.summary,
    "Meta description must match the canonical profile summary."
  );
  assert(
    meta.byProperty["og:title"] === expectedTitle,
    "og:title must match the page title."
  );
  assert(
    meta.byProperty["og:description"] === profile.summary,
    "og:description must match the canonical profile summary."
  );
  assert(
    meta.byProperty["og:url"] === BASE_URL,
    "og:url must equal the canonical URL."
  );
  assert(
    meta.byName["twitter:title"] === expectedTitle,
    "twitter:title must match the page title."
  );
  assert(
    meta.byName["twitter:description"] === profile.summary,
    "twitter:description must match the canonical profile summary."
  );
  assert(meta.byProperty["og:type"] === "profile", "og:type must remain profile.");
  assert(meta.byProperty["og:locale"] === "en_GB", "og:locale must remain en_GB.");

  const canonical = links.find((link) => link.rel === "canonical");
  assert(canonical && canonical.href === BASE_URL, "Canonical link must point to the site root.");

  const modified = meta.byName["dcterms.modified"];
  assert(/^\d{4}-\d{2}-\d{2}$/.test(modified || ""), "dcterms.modified must use YYYY-MM-DD.");
  const updated = meta.byProperty["og:updated_time"];
  assert(
    updated === `${modified}T00:00:00+00:00`,
    "og:updated_time must match dcterms.modified."
  );

  assert(
    !("article:modified_time" in meta.byProperty) &&
      !("article:author" in meta.byProperty),
    "Article-specific Open Graph tags must not be present."
  );
  for (const property of Object.keys(meta.byProperty)) {
    assert(
      !property.startsWith("article:"),
      `Unexpected article Open Graph property: ${property}`
    );
  }

  const removedMetaNames = [
    "language",
    "subject",
    "contact",
    "application-name",
    "apple-mobile-web-app-title",
    "abstract",
    "topic",
    "classification",
    "copyright",
    "dcterms.subject",
    "dcterms.rightsHolder",
    "geo.region",
    "geo.placename",
    "keywords",
    "twitter:label1",
    "twitter:data1",
    "twitter:label2",
    "twitter:data2",
    "twitter:url",
    "twitter:image:width",
    "twitter:image:height"
  ];
  for (const name of removedMetaNames) {
    assert(!(name in meta.byName), `Non-standard or redundant meta tag remains: ${name}`);
  }
  for (const name of ["content-language"]) {
    assert(!(name in meta.byHttpEquiv), `Redundant http-equiv meta remains: ${name}`);
  }
  for (const property of ["og:image:secure_url", "og:see_also"]) {
    assert(!(property in meta.byProperty), `Redundant Open Graph meta remains: ${property}`);
  }

  assert(
    meta.byName.viewport &&
      meta.byName.viewport.includes("width=device-width"),
    "Viewport meta must remain responsive."
  );
  assert(
    meta.byName.robots &&
      meta.byName.robots.includes("index, follow"),
    "Robots meta must allow indexing."
  );

  const htmlTag = html.match(/<html\b[^>]*>/i);
  assert(htmlTag && /lang="en-GB"/.test(htmlTag[0]), "html lang must remain en-GB.");

  const person = jsonLd["@graph"].find((node) => node["@type"] === "Person");
  const page = jsonLd["@graph"].find(
    (node) => node["@type"] === "ProfilePage"
  );
  const website = jsonLd["@graph"].find(
    (node) => node["@type"] === "WebSite"
  );
  assert(person && page && website, "Missing required JSON-LD graph nodes.");
  assert(
    page.dateModified === modified,
    "Schema.org dateModified must match dcterms.modified."
  );

  const sitemap = read("sitemap.xml");
  const rootLastmod = sitemap.match(
    /<loc>https:\/\/m-lally\.github\.io\/<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/
  );
  assert(
    rootLastmod && rootLastmod[1] === modified,
    "Sitemap lastmod must match the page modification date."
  );
  const sitemapDates = [...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)];
  assert(sitemapDates.length >= 2, "Sitemap must keep entries for the site and CV.");
  sitemapDates.forEach((entry) =>
    assert(
      /^\d{4}-\d{2}-\d{2}$/.test(entry[1]),
      `Invalid sitemap lastmod: ${entry[1]}`
    )
  );
}

function validateJsonLd(jsonLd, profile) {
  const graph = jsonLd["@graph"];
  const types = graph.map((node) => node["@type"]);
  for (const type of REQUIRED_GRAPH_TYPES) {
    assert(types.includes(type), `JSON-LD graph is missing ${type}.`);
  }

  const person = graph.find((node) => node["@type"] === "Person");
  const page = graph.find((node) => node["@type"] === "ProfilePage");
  const website = graph.find((node) => node["@type"] === "WebSite");
  const image = graph.find((node) => node["@type"] === "ImageObject");
  const breadcrumb = graph.find(
    (node) => node["@type"] === "BreadcrumbList"
  );

  assert(person["@id"] === `${BASE_URL}#person`, "Person @id must be canonical.");
  assert(person.name === profile.name, "Person name mismatch.");
  assert(person.jobTitle === profile.jobTitle, "Person jobTitle mismatch.");
  assert(person.description === profile.summary, "Person description mismatch.");
  assert(person.url === BASE_URL, "Person url mismatch.");
  assert(page.description === profile.summary, "ProfilePage description mismatch.");
  assert(website.description === profile.summary, "WebSite description mismatch.");
  assert(!("license" in website), "WebSite must not declare a licence.");
  assert(page.about && page.about["@id"] === person["@id"], "ProfilePage must link to Person.");
  assert(page.mainEntity && page.mainEntity["@id"] === person["@id"], "ProfilePage mainEntity mismatch.");
  assert(page.isPartOf && page.isPartOf["@id"] === website["@id"], "ProfilePage must be part of WebSite.");
  assert(image && image["@id"] === `${BASE_URL}#avatar`, "ImageObject @id mismatch.");
  assert(breadcrumb && breadcrumb["@id"] === `${BASE_URL}#breadcrumb`, "BreadcrumbList @id mismatch.");

  assert(Array.isArray(person.sameAs), "Person sameAs must be an array.");
  assert(
    !person.sameAs.some((url) => /calendly\.com/i.test(url)),
    "Calendly must not appear in Person sameAs."
  );
  assert(person.sameAs.includes(profile.contact.github), "GitHub must remain in sameAs.");
  assert(person.sameAs.includes(profile.contact.linkedin), "LinkedIn must remain in sameAs.");
  assert(
    !person.sameAs.includes(profile.contact.website),
    "The canonical website should be represented by url, not sameAs."
  );

  const contacts = Array.isArray(person.contactPoint)
    ? person.contactPoint
    : [person.contactPoint];
  assert(
    contacts.some((contact) => contact && contact.url === profile.contact.booking),
    "Calendly must be represented as a booking contact point."
  );

  const expectedKnows = new Set([
    ...profile.specialisms,
    ...profile.coreTechnologies,
    ...Object.values(profile.skills).flat()
  ]);
  assert(Array.isArray(person.knowsAbout), "Person knowsAbout must be an array.");
  assert(
    person.knowsAbout.length === expectedKnows.size &&
      person.knowsAbout.every((item) => expectedKnows.has(item)),
    "Person knowsAbout must match established skills and specialisms."
  );
  assert(
    !person.knowsAbout.some((item) => /peer-to-peer/i.test(item)),
    "Peer-to-peer networking must not be listed as an established skill."
  );

  const expectedRoles = profile.experience.flatMap((entry) =>
    entry.roles.map((role) => ({ entry, role }))
  );
  assert(
    Array.isArray(person.worksFor) && person.worksFor.length === expectedRoles.length,
    "Person worksFor must include every role in the employment history."
  );
  expectedRoles.forEach(({ entry, role }, index) => {
    const item = person.worksFor[index];
    assert(item["@type"] === "EmployeeRole", `${entry.company} role must use EmployeeRole.`);
    assert(item.roleName === role.title, `${entry.company} roleName mismatch.`);
    assert(item.startDate === entry.startDate, `${entry.company} startDate mismatch.`);
    if (entry.endDate) {
      assert(item.endDate === entry.endDate, `${entry.company} endDate mismatch.`);
    } else {
      assert(!("endDate" in item), `${entry.company} current role must not have an endDate.`);
    }
    assert(
      item.worksFor && item.worksFor["@type"] === "Organization",
      `${entry.company} must reference an Organization.`
    );
    assert(item.worksFor.name === entry.company, `${entry.company} organization name mismatch.`);
    assert(
      Array.isArray(item.keywords) &&
        JSON.stringify(item.keywords) === JSON.stringify(role.techStack),
      `${entry.company} JSON-LD keywords mismatch.`
    );
    assert(
      item.description === role.highlights.join(" "),
      `${entry.company} JSON-LD description mismatch.`
    );
  });

  const credential = person.hasCredential && person.hasCredential[0];
  assert(credential && credential.name === profile.qualifications[0].name, "Credential mismatch.");
  assert(credential.recognizedBy.name === profile.qualifications[0].awardingBody, "Credential awarding body mismatch.");
  assert(credential.dateCreated === profile.qualifications[0].year, "Credential year mismatch.");
}

function validateHtmlStructure(html, profile) {
  assert(
    /<body>[\s\S]*?<a class="skip-link" href="#content">Skip to main content<\/a>\s*<main id="content"/.test(html),
    "A skip link to #content must immediately precede the main landmark."
  );
  assert((html.match(/<h1\b/gi) || []).length === 1, "Page must contain exactly one H1.");
  assert(/<main\b[^>]*id="content"/.test(html), "Main landmark must keep id=content.");

  const headings = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map(
    (match) => ({ level: Number(match[1]), text: normalize(match[2]) })
  );
  assert(headings.length > 0 && headings[0].level === 1, "First heading must be the H1.");
  for (let index = 1; index < headings.length; index += 1) {
    assert(
      headings[index].level <= headings[index - 1].level + 1,
      `Heading level skipped before "${headings[index].text}".`
    );
  }
  const allowedHeadings = new Set(
    profile.experience.map((entry) => new Set([entry.company, ...entry.roles.map((role) => role.title)]))
      .flatMap((set) => [...set])
  );
  const h3Employers = headings.filter(
    (heading) =>
      heading.level === 3 &&
      profile.experience.some((entry) => entry.company === heading.text)
  );
  assert(h3Employers.length === 16, "All 16 employers must be H3 headings.");
  const h4Roles = headings.filter(
    (heading) =>
      heading.level === 4 && allowedHeadings.has(heading.text)
  );
  assert(
    h4Roles.length === profile.experience.flatMap((entry) => entry.roles).length,
    "Every role title must be a subordinate H4 heading."
  );

  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
  assert(duplicates.length === 0, `Duplicate HTML ids: ${duplicates.join(", ")}`);

  for (const match of html.matchAll(/href="#([^"]+)"/g)) {
    assert(ids.includes(match[1]), `Internal anchor target is missing: #${match[1]}`);
  }
  for (const match of html.matchAll(/aria-labelledby="([^"]+)"/g)) {
    for (const id of match[1].split(/\s+/)) {
      assert(ids.includes(id), `aria-labelledby target is missing: ${id}`);
    }
  }
  for (const match of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/gi)) {
    const attributes = parseAttributes(match[0]);
    assert(
      (attributes.rel || "").includes("noopener") &&
        (attributes.rel || "").includes("noreferrer"),
      "External target=_blank links must include rel=noopener noreferrer."
    );
  }

  const experienceStart = html.indexOf("<!-- PROFILE_EXPERIENCE_START -->");
  const experienceEnd = html.indexOf("<!-- PROFILE_EXPERIENCE_END -->");
  assert(
    experienceStart !== -1 && experienceEnd > experienceStart,
    "Experience markers are missing from index.html."
  );
  const experienceHtml = html.slice(experienceStart, experienceEnd);
  const articles = [
    ...experienceHtml.matchAll(
      /<article\b[^>]*class="experience-entry"[^>]*>[\s\S]*?<\/article>/gi
    )
  ];
  assert(
    articles.length === profile.experience.length,
    `Expected ${profile.experience.length} semantic experience articles; found ${articles.length}.`
  );

  articles.forEach((articleMatch, index) => {
    const entry = profile.experience[index];
    const article = articleMatch[0];
    const opening = article.match(/<article\b[^>]*>/i)[0];
    const articleAttrs = parseAttributes(opening);
    const company = article.match(
      /<h3\b[^>]*class="[^"]*\bexperience-title\b[^"]*"[^>]*>([\s\S]*?)<\/h3>/i
    );
    assert(company, `${entry.company} missing H3 employer heading.`);
    assert(
      normalize(company[1]) === entry.company,
      `${entry.company} heading text mismatch.`
    );
    const h3Attrs = parseAttributes(company[0]);
    assert(
      articleAttrs["aria-labelledby"] === h3Attrs.id,
      `${entry.company} article aria-labelledby must reference its heading id.`
    );
    assert(
      /<header\b[^>]*class="[^"]*company-wrapper[^"]*"[^>]*>[\s\S]*?<\/header>/i.test(article),
      `${entry.company} must use a header element for employer and dates.`
    );

    const times = [...article.matchAll(
      /<time\b[^>]*datetime="([^"]+)"[^>]*>([\s\S]*?)<\/time>/gi
    )].map((match) => ({ datetime: match[1], text: normalize(match[2]) }));
    const expectedTimes = [
      { datetime: entry.startDate, text: formatMonth(entry.startDate) }
    ];
    if (entry.endDate) {
      expectedTimes.push({
        datetime: entry.endDate,
        text: formatMonth(entry.endDate)
      });
    }
    assert(
      times.length === expectedTimes.length,
      `${entry.company} must have ${expectedTimes.length} time element(s).`
    );
    expectedTimes.forEach((expected, timeIndex) => {
      assert(
        /^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(times[timeIndex].datetime),
        `${entry.company} has invalid time datetime.`
      );
      assert(
        times[timeIndex].datetime === expected.datetime &&
          times[timeIndex].text === expected.text,
        `${entry.company} time ${timeIndex + 1} mismatch.`
      );
    });
    if (!entry.endDate) {
      assert(/\bPresent\b/.test(normalize(article)), `${entry.company} must show Present.`);
    }

    const roleHeadings = [...article.matchAll(/<h4\b[^>]*>([\s\S]*?)<\/h4>/gi)];
    assert(
      roleHeadings.length === entry.roles.length,
      `${entry.company} role heading count mismatch.`
    );
    entry.roles.forEach((role, roleIndex) => {
      assert(
        normalize(roleHeadings[roleIndex][1]) === role.title,
        `${entry.company} role heading mismatch.`
      );
    });

    const techMatches = [...article.matchAll(
      /<ul\b[^>]*class="[^"]*\btech-stack\b[^"]*"[^>]*>([\s\S]*?)<\/ul>/gi
    )];
    assert(techMatches.length === entry.roles.length, `${entry.company} tech stack count mismatch.`);
    entry.roles.forEach((role, roleIndex) => {
      const technologies = [
        ...techMatches[roleIndex][1].matchAll(
          /<li\b[^>]*class="[^"]*\btech-tag\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi
        )
      ].map((match) => normalize(match[1]));
      assert(
        JSON.stringify(technologies) === JSON.stringify(role.techStack),
        `${entry.company} technology stack mismatch.`
      );
      const bulletList = article.match(
        /<ul\b[^>]*class="[^"]*\bjob-bullets\b[^"]*"[^>]*>([\s\S]*?)<\/ul>/i
      );
      assert(bulletList, `${entry.company} missing achievements list.`);
      const bullets = [
        ...bulletList[1].matchAll(/<li\b[^>]*>[\s\S]*?<span>([\s\S]*?)<\/span\s*>[\s\S]*?<\/li>/gi)
      ].map((match) => normalize(match[1]));
      assert(
        bullets.length === role.highlights.length &&
          bullets.every(
            (bullet, bulletIndex) => bullet === role.highlights[bulletIndex]
          ),
        `${entry.company} achievement bullet mismatch.`
      );
      if (role.employmentType) {
        assert(
          normalize(article).includes(role.employmentType),
          `${entry.company} missing employment type badge.`
        );
      }
    });
  });

  assert(
    /<h2[^>]*id="experience-title"[^>]*>Experience<\/h2>/i.test(html),
    "Experience section must use an H2 heading."
  );
  assert(
    /<h2[^>]*id="tech-title"[^>]*>Technical Skills &amp; Engineering Expertise<\/h2>/i.test(html),
    "Technology section must use the improved heading."
  );
}

function validateVisibleContent(html, profile) {
  const fullText = normalize(html);
  for (const paragraph of [
    ...profile.engineeringProfile,
    ...profile.leadership
  ]) {
    assert(fullText.includes(normalize(paragraph)), `Visible page is missing profile paragraph: ${paragraph.slice(0, 40)}...`);
  }

  assert(fullText.includes(profile.aiEngineering.lede), "AI lede mismatch.");
  profile.aiEngineering.paragraphs.forEach((paragraph) =>
    assert(fullText.includes(normalize(paragraph)), "AI engineering paragraph mismatch.")
  );
  const aiCapabilities = [
    ...html
      .matchAll(/<ul\b[^>]*class="[^"]*\bai-capabilities\b[^"]*"[^>]*>([\s\S]*?)<\/ul>/gi)
  ];
  assert(aiCapabilities.length === 1, "AI capabilities list is missing.");
  const capabilityItems = [
    ...aiCapabilities[0][1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)
  ].map((match) => normalize(match[1]));
  assert(
    JSON.stringify(capabilityItems) === JSON.stringify(profile.aiEngineering.capabilities),
    "AI capabilities list mismatch."
  );

  const buildCards = [
    ...html.matchAll(
      /<article\b[^>]*class="[^"]*\bbuild-card\b[^"]*"[^>]*>[\s\S]*?<h3>([\s\S]*?)<\/h3>[\s\S]*?<p>([\s\S]*?)<\/p>[\s\S]*?<\/article>/gi
    )
  ].map((match) => ({
    title: normalize(match[1]),
    description: normalize(match[2])
  }));
  assert(
    buildCards.length === profile.whatIBuild.length &&
      buildCards.every(
        (card, index) =>
          card.title === profile.whatIBuild[index].title &&
          card.description === normalize(profile.whatIBuild[index].description)
      ),
    "What I build cards mismatch profile data."
  );

  const qualificationSection = html.match(
    /<section\b[^>]*class="[^"]*\bqualifications\b[^"]*"[^>]*>[\s\S]*?<\/section>/i
  );
  assert(qualificationSection, "Qualifications section is missing.");
  const qualificationText = normalize(qualificationSection[0]);
  const qualification = profile.qualifications[0];
  assert(qualificationText.includes(qualification.name), "Qualification title mismatch.");
  assert(qualificationText.includes(qualification.awardingBody), "Qualification awarding body mismatch.");
  assert(qualificationText.includes(qualification.year), "Qualification year mismatch.");
  assert(profile.qualifications.length === 1, "Only the established degree qualification should be listed.");
  assert(!/AWS\s+Certified/i.test(fullText), "Removed AWS qualification must not reappear.");
  assert(!/\btel:/i.test(html) && !/Phone number/i.test(html), "Phone number must not reappear.");
  assert(!profile.contact.phone, "profile.json must not contain a phone number.");

  const technologySection = html.match(
    /<section\b[^>]*class="[^"]*\btechnology\b[^"]*"[^>]*>[\s\S]*?<\/section>/i
  );
  assert(technologySection, "Technology section is missing.");
  const coreStack = [
    ...technologySection[0].matchAll(
      /<span\b[^>]*class="[^"]*\bcore-stack__item\b[^"]*"[^>]*>([\s\S]*?)<\/span\s*>/gi
    )
  ].map((match) => normalize(match[1]));
  assert(
    JSON.stringify(coreStack) === JSON.stringify(profile.coreTechnologies),
    "Core stack mismatch."
  );
  const techCategories = [
    ...technologySection[0].matchAll(
      /<div\b[^>]*class="[^"]*\btech-category\b[^"]*"[^>]*>[\s\S]*?<h3>([\s\S]*?)<\/h3>[\s\S]*?<ul\b[^>]*class="[^"]*\btech-list\b[^"]*"[^>]*>([\s\S]*?)<\/ul>[\s\S]*?<\/div>/gi
    )
  ].map((match) => ({
    category: normalize(match[1]),
    items: [...match[2].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((item) =>
      normalize(item[1])
    )
  }));
  const expectedCategories = Object.entries(profile.skills).map(
    ([category, items]) => ({ category, items })
  );
  assert(
    JSON.stringify(techCategories) === JSON.stringify(expectedCategories),
    "Technology categories do not match profile.json skills."
  );

  const interestsSection = html.match(
    /<section\b[^>]*class="[^"]*\binterests\b[^"]*"[^>]*>[\s\S]*?<\/section>/i
  );
  assert(interestsSection, "Interests section is missing.");
  const interestsText = normalize(interestsSection[0]);
  assert(
    interestsText.includes(normalize(profile.currentInterests.summary)),
    "Interests summary mismatch."
  );
  const interestRoles = [
    ...interestsSection[0].matchAll(
      /<div\b[^>]*class="[^"]*\binterest-roles\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi
    )
  ].flatMap((match) =>
    [...match[1].matchAll(/<span\b[^>]*class="[^"]*\binterest-tag\b[^"]*"[^>]*>([\s\S]*?)<\/span\s*>/gi)].map(
      (tag) => normalize(tag[1])
    )
  );
  assert(
    JSON.stringify(interestRoles) === JSON.stringify(profile.currentInterests.roles),
    "Interest roles mismatch."
  );
  profile.currentInterests.areas.forEach((area) =>
    assert(
      interestsText.includes(`Interest area: ${area}`),
      `Interest area is missing: ${area}`
    )
  );
  assert(
    interestsText.includes(profile.currentInterests.location),
    "Interest location mismatch."
  );
}

function validateAccessibilityAndAssets(html, profile) {
  const meta = parseMeta(html);
  for (const label of [
    "Email marc.lally@gmail.com",
    "Book a meeting",
    "Download CV",
    "GitHub",
    "LinkedIn"
  ]) {
    assert(
      html.includes(`aria-label="${label}"`),
      `Accessible label is missing: ${label}`
    );
  }
  assert(
    meta.byName["twitter:card"] === "summary_large_image",
    "Twitter card metadata is missing."
  );
  assert(meta.byProperty["og:image"] === `${BASE_URL}avatar.jpg`, "og:image mismatch.");
  const links = parseLinks(html);
  const fontLinks = links.filter((link) =>
    (link.href || "").includes("fonts.googleapis.com/css2")
  );
  assert(fontLinks.length === 1, "Google Fonts must be loaded once from HTML.");
  const stylesheets = links.filter((link) => link.rel === "stylesheet");
  assert(
    stylesheets.some((link) => (link.href || "").endsWith("index.css")),
    "index.css must be linked as the stylesheet."
  );

  for (const cssFile of ["index.css", "styles.css"]) {
    const css = read(cssFile);
    assert(
      !/@import\s+url\(["']?https:\/\/fonts\.googleapis\.com/i.test(css),
      `${cssFile} must not duplicate the Google Fonts import.`
    );
    assert(
      css.includes("@media (prefers-reduced-motion: reduce)"),
      `${cssFile} must retain reduced-motion support.`
    );
    assert(
      css.includes(".experience-entry") &&
        css.includes("grid-template-columns"),
      `${cssFile} must style the semantic experience grid.`
    );
  }
  const scss = read("styles.scss");
  assert(
    !/@import\s+["']?https:\/\/fonts\.googleapis\.com/i.test(scss),
    "styles.scss must not reintroduce the Google Fonts import."
  );

  const cvLinks = [
    ...html.matchAll(/<a\b[^>]*href="([^"]*cv\/cv\.pdf[^"]*)"[^>]*>/gi)
  ];
  assert(cvLinks.length >= 2, "CV download links must remain present in hero and footer.");
  cvLinks.forEach((match) => {
    assert(
      match[1] === EXPECTED_CV_HREF,
      `CV link changed unexpectedly: ${match[1]}`
    );
    assert(/\bdownload="cv\.pdf"/.test(match[0]), "CV link must retain download attribute.");
  });
  assert(fs.existsSync(path.join(ROOT_DIR, "cv", "cv.pdf")), "cv/cv.pdf is missing.");
  assert(
    profile.contact.cv === `${BASE_URL}cv/cv.pdf`,
    "profile.json CV URL mismatch."
  );

  const js = read("index.js");
  assert(
    /const mobileQuery = "\(max-width: 768px\)"/.test(js) &&
      /if \(appWindow\.matchMedia\(mobileQuery\)\.matches\) return;/.test(js),
    "Calendly mobile bypass must remain intact."
  );
  assert(
    /if \(loadPromise\) return loadPromise;/.test(js) &&
      /if \(pendingOpen \|\| now - lastAttempt < attemptCooldownMs\) return;/.test(js),
    "Calendly loader must guard against duplicate injection and rapid clicks."
  );
  assert(
    /appWindow\.location\.assign\(fallbackUrl\)/.test(js),
    "Calendly failure path must navigate to the booking link."
  );
}

function validateAiFiles(profile) {
  const llms = read("llms.txt");
  const llmsFull = read("llms-full.txt");

  assert(
    !/suggested citation/i.test(llms),
    "llms.txt must not contain a suggested citation."
  );
  assert(llms.includes(`> ${profile.summary}`), "llms.txt must include the canonical summary.");
  assert(
    llmsFull.includes(`> ${profile.summary}`),
    "llms-full.txt must include the canonical summary."
  );
  assert(
    !/peer-to-peer/i.test(
      JSON.stringify(profile.specialisms) + JSON.stringify(profile.skills)
    ),
    "Peer-to-peer networking must remain separate from established skills."
  );
  assert(
    llms.includes("Interest area: Peer-to-peer Networking"),
    "llms.txt must list peer-to-peer networking as a current interest area."
  );
  assert(
    llmsFull.includes("Interest area: Peer-to-peer Networking"),
    "llms-full.txt must list peer-to-peer networking as a current interest area."
  );

  for (const entry of profile.experience) {
    assert(
      llms.includes(`— ${entry.roles[0].title} (`),
      `llms.txt is missing experience for ${entry.company}.`
    );
    assert(
      llms.includes(entry.company),
      `llms.txt is missing ${entry.company}.`
    );
    assert(
      llmsFull.includes(`### ${entry.company} —`),
      `llms-full.txt is missing ${entry.company} heading.`
    );
    for (const role of entry.roles) {
      assert(
        llmsFull.includes(`**${role.title}**`),
        `llms-full.txt is missing role title for ${entry.company}.`
      );
      assert(
        llmsFull.includes(`Tech: ${role.techStack.join(", ")}`),
        `llms-full.txt is missing tech stack for ${entry.company}.`
      );
      role.highlights.forEach((highlight) =>
        assert(
          llmsFull.includes(`- ${highlight}`),
          `llms-full.txt is missing achievement for ${entry.company}.`
        )
      );
    }
  }

  for (const [category, items] of Object.entries(profile.skills)) {
    assert(
      llmsFull.includes(`- **${category}**: ${items.join(", ")}`),
      `llms-full.txt is missing skill category ${category}.`
    );
  }
  assert(
    llmsFull.includes(profile.aiEngineering.lede),
    "llms-full.txt is missing AI engineering content."
  );
  assert(
    llms.includes("Computer Science BSc — University College London, 1992"),
    "llms.txt qualification mismatch."
  );
  for (const text of [llms, llmsFull]) {
    assert(!/\btel:/i.test(text), "AI profile files must not contain phone links.");
  }
}

function validateSite() {
  assert(fs.existsSync(path.join(ROOT_DIR, "index.html")), "index.html is missing.");
  const profile = JSON.parse(read("profile.json"));
  validateProfile(profile);

  // Ensure generated files match profile.json exactly before checking contents.
  const { files } = buildOutputs();
  for (const [filePath, expectedContent] of Object.entries(files)) {
    const current = fs.readFileSync(filePath, "utf8");
    assert(
      current === expectedContent,
      `${path.relative(ROOT_DIR, filePath)} is out of sync with profile.json. Run npm run sync:profile.`
    );
  }

  const html = read("index.html");
  const jsonLd = parseJsonLd(html);
  validateMetadata(html, profile, jsonLd);
  validateJsonLd(jsonLd, profile);
  validateHtmlStructure(html, profile);
  validateVisibleContent(html, profile);
  validateAccessibilityAndAssets(html, profile);
  validateAiFiles(profile);

  return true;
}

if (require.main === module) {
  try {
    validateSite();
    console.log("Site validation passed.");
  } catch (error) {
    console.error(`Site validation failed: ${error.message}`);
    process.exit(1);
  }
}

module.exports = {
  validateSite,
  parseJsonLd,
  parseMeta
};
