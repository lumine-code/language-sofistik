const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

describe("SOFiSTiK DEF grammar", () => {
  let editor;

  const setUp = async (text) => {
    editor = await lumine.workspace.open(
      path.join(__dirname, "../../spec/fixtures", "sofistik.def"),
    );
    if (text != null) editor.setText(text);
    await editor.whenGrammarSettled();
    await editor.getBuffer().getLanguageMode().atTransactionEnd();
    return editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => node.parent == null);
  };

  const scopesAt = (text, offset = 0) => {
    const index = editor.getText().indexOf(text);
    assert.notEqual(index, -1);
    const position = editor.getBuffer().positionForCharacterIndex(index + offset);
    return editor.scopeDescriptorForBufferPosition(position).getScopesArray();
  };

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-sofistik");
  });

  afterEach(() => editor?.destroy());

  it("selects DEF configuration by filename without claiming other DEF files", () => {
    for (const filename of ["sofistik.def", "SOFISTIK.DEF", path.join("project", "Sofistik.Def")]) {
      const grammar = lumine.grammars.selectGrammar(filename, "");
      assert.equal(grammar.scopeName, "source.sofistik.def");
      assert.equal(grammar.type, "tree-sitter");
    }
    for (const filename of ["model.def", "library.def", "sofistik.definition"]) {
      assert.notEqual(lumine.grammars.selectGrammar(filename, "").scopeName, "source.sofistik.def");
    }
  });

  it("parses environment assignments and sectioned standard mappings", async () => {
    const root = await setUp();
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("assignment").length, 6);
    assert.deepEqual(
      root.descendantsOfType("section_name").map((node) => node.text),
      ["STANDARDS", "MAPPING"],
    );
    assert.ok(scopesAt("SOFISTIK_C").includes("variable.other.key.sofistik"));
    assert.ok(scopesAt("49").includes("string.unquoted.sofistik"));
    assert.ok(!scopesAt("49").includes("constant.numeric.sofistik"));
    assert.ok(scopesAt("STANDARDS").includes("entity.name.section.sofistik"));
    assert.ok(
      scopesAt("[STANDARDS]").includes(
        "punctuation.definition.section.begin.bracket.square.sofistik",
      ),
    );
    assert.ok(scopesAt("=49").includes("punctuation.separator.key-value.sofistik"));
    assert.ok(scopesAt("SIZE -HP 0").includes("string.unquoted.sofistik"));
    assert.ok(scopesAt("DIN_EN199X-200X@@0,@702").includes("string.unquoted.sofistik"));
    assert.ok(scopesAt("# standard mapping", 2).includes("string.unquoted.sofistik"));
    assert.ok(!scopesAt("# standard mapping", 2).includes("comment.line.sofistik"));
  });

  it("keeps inline hashes and other value punctuation literal", async () => {
    const root = await setUp(
      "# Full-line comment\r\nKEY-@@ = C:\\Program Files\\SOFiSTiK;$DATA,@@2=a=b # trailing\r\nEMPTY =\r\n",
    );
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("assignment").length, 2);
    assert.deepEqual(
      root.descendantsOfType("key").map((node) => node.text),
      ["KEY-@@ ", "EMPTY "],
    );
    assert.deepEqual(
      root.descendantsOfType("value").map((node) => node.text),
      [" C:\\Program Files\\SOFiSTiK;$DATA,@@2=a=b # trailing"],
    );
    assert.deepEqual(
      root.descendantsOfType("comment").map((node) => node.text),
      ["# Full-line comment"],
    );
    for (const text of ["Program Files", ";$DATA", "@@2=a=b", "# trailing"]) {
      assert.ok(scopesAt(text).includes("string.unquoted.sofistik"));
      assert.ok(!scopesAt(text).includes("comment.line.sofistik"));
    }
    assert.ok(scopesAt("# Full-line comment", 2).includes("comment.line.sofistik"));
    assert.ok(scopesAt("# Full-line comment").includes("punctuation.definition.comment.sofistik"));
  });

  it("treats a hash-prefixed line with an equals sign as a literal assignment", async () => {
    const root = await setUp("# description\n#SOFISTIK_C=49\n# Another description\n");
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("assignment").length, 1);
    assert.deepEqual(
      root.descendantsOfType("key").map((node) => node.text),
      ["#SOFISTIK_C"],
    );
    assert.deepEqual(
      root.descendantsOfType("comment").map((node) => node.text),
      ["# description", "# Another description"],
    );
    assert.ok(scopesAt("#SOFISTIK_C").includes("variable.other.key.sofistik"));
    assert.ok(!scopesAt("#SOFISTIK_C").includes("comment.line.sofistik"));
  });

  it("folds a section without folding the following header", async () => {
    await setUp("[STANDARDS]\nFIRST = one\nSECOND = two\n[MAPPING]\nTHIRD = three\n");
    assert.equal(editor.isFoldableAtBufferRow(0), true);
    editor.foldBufferRow(0);
    const ranges = editor.displayLayer.foldRangesSnapshot();
    assert.deepEqual(
      ranges.map((range) => [range.start.row, range.end.row]),
      [[0, 2]],
    );
  });

  it("uses hash comments when toggling a configuration assignment", async () => {
    await setUp("SOFISTIK_C=49\n");
    editor.toggleLineCommentsForBufferRows(0, 0);
    assert.equal(editor.lineTextForBufferRow(0), "# SOFISTIK_C=49");
    editor.toggleLineCommentsForBufferRows(0, 0);
    assert.equal(editor.lineTextForBufferRow(0), "SOFISTIK_C=49");
  });

  it("offers the PROG snippet only in CADINP grammars", async () => {
    // From this package's working directory, "snippets" is also an asset path.
    const { path: packagePath } = lumine.packages.getAvailablePackage("snippets");
    const { mainModule: snippets } = await lumine.packages.activatePackage(packagePath);
    await snippets.waitForSnippetsLoaded();
    const service = snippets.provideSnippets();
    await setUp("");

    for (const scope of [
      "source.sofistik.def",
      "source.sofistik",
      "source.sofistik.include.aqua",
    ]) {
      editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
      await editor.whenGrammarSettled();
      const { prog } = service.snippetsForScopes(editor.getLastCursor().getScopeDescriptor());
      if (scope === "source.sofistik.def") {
        assert.equal(prog, undefined, scope);
      } else {
        assert.equal(prog?.prefix, "prog", scope);
      }
    }
  });
});
