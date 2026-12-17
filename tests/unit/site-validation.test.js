const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { validateSite } = require("../../scripts/validate-site.js");

const rootDir = path.resolve(__dirname, "..", "..");
const profile = JSON.parse(
  fs.readFileSync(path.join(rootDir, "profile.json"), "utf8")
);

test("site passes content, semantics, metadata, accessibility and parity validation", () => {
  assert.equal(validateSite(), true);
});

test("profile retains the complete 16-employer employment history and achievements", () => {
  assert.equal(profile.experience.length, 16);
  assert.equal(profile.experience[0].endDate, null);
  assert.ok(
    profile.experience
      .slice(1)
      .every((entry) => typeof entry.endDate === "string")
  );
  profile.experience.forEach((entry) => {
    assert.ok(entry.roles.length >= 1, `${entry.company} must keep its role`);
    entry.roles.forEach((role) => {
      assert.ok(role.techStack.length > 0, `${entry.company} must keep its tech stack`);
      assert.ok(
        role.highlights.length >= 6,
        `${entry.company} must keep its achievement bullets`
      );
    });
  });
  assert.equal(
    profile.experience.reduce(
      (count, entry) =>
        count + entry.roles.reduce((total, role) => total + role.highlights.length, 0),
      0
    ),
    101
  );
});

test("profile keeps peer-to-peer networking as an interest rather than an established skill", () => {
  assert.ok(
    profile.currentInterests.areas.includes("Peer-to-peer Networking")
  );
  assert.doesNotMatch(profile.currentInterests.summary, /^$/);
  const established = [
    ...profile.specialisms,
    ...profile.coreTechnologies,
    ...Object.values(profile.skills).flat()
  ];
  assert.ok(established.every((item) => !/peer-to-peer/i.test(item)));
});
