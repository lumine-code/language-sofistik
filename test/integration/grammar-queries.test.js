const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const PACKAGE_NAME = "language-sofistik";
const EXPECTED_GRAMMARS = 7;
const HIGHLIGHTS_QUERY = fs.readFileSync(
  path.join(__dirname, "../..", "grammars", "sofistik-highlights.scm"),
  "utf8",
);

describe(`${PACKAGE_NAME} Tree-sitter queries`, () => {
  let grammars;

  beforeEach(async () => {
    grammars = await globalThis.grammarFixtures.load(PACKAGE_NAME);
  });

  it(`registers all ${EXPECTED_GRAMMARS} Tree-sitter grammar config(s)`, () => {
    assert.equal(grammars.length, EXPECTED_GRAMMARS);
  });

  it("loads the parser and compiles every query", () =>
    globalThis.grammarFixtures.compileQueries(grammars));

  it("dispatches string scopes through named nodes rather than text predicates", () => {
    assert.ok(!HIGHLIGHTS_QUERY.includes("((string)"));
    for (const type of [
      "single_quoted_string",
      "double_quoted_string",
      "single_doubled_quoted_string",
      "double_doubled_quoted_string",
      "unterminated_single_quoted_string",
      "unterminated_double_quoted_string",
    ]) {
      assert.ok(HIGHLIGHTS_QUERY.includes(`(${type})`));
    }
  });
});
