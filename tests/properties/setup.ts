import * as hegel from "@hegeldev/hegel";

// Hegel picks its settings profile from the environment: `development`
// locally (100 cases, random seed, failures saved in .hegel/) and `ci` on a CI
// server (100 cases, derandomized, no example database).
//
// PROPERTY_TESTS=nightly asks for a deeper, randomized search. Hegel's own
// HEGEL_DEFAULT_PROFILE can't name a profile registered here, because
// registering one already resolves that variable.
//
// PROPERTY_STATISTICS=1 prints, after each property, the share of test cases
// that recorded each event: how often a property reached what it tests.
// Vitest hides what passing tests print unless asked:
//
//   PROPERTY_STATISTICS=1 npx vitest run --project properties --silent=false
const nightly = process.env.PROPERTY_TESTS === "nightly";
const statistics = process.env.PROPERTY_STATISTICS === "1";
if (nightly || statistics) {
  hegel.registerProfile("properties", {
    ...(nightly ? { testCases: 2000, derandomize: false } : {}),
    ...(statistics ? { showStatistics: true } : {}),
  });
  hegel.setDefaultProfile("properties");
}
