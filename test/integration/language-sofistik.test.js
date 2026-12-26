const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

describe("language-sofistik", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-sofistik");
  });

  it("selects Tree-sitter for input files", () => {
    for (const extension of ["dat", "gra", "grb", "results", "include"]) {
      const grammar = lumine.grammars.selectGrammar(`model.${extension}`, "");
      assert.equal(grammar.scopeName, "source.sofistik");
      assert.equal(grammar.type, "tree-sitter");
    }
  });

  it("uses the central log grammar for output files", async () => {
    await lumine.packages.activatePackage("language-log");
    for (const extension of ["erg", "lst", "prt", "urs"]) {
      const grammar = lumine.grammars.selectGrammar(`report.${extension}`, "");
      assert.equal(grammar.scopeName, "text.sofistik-output");
      assert.equal(grammar.type, "tree-sitter");
    }
  });

  it("parses the main fixture without errors", async () => {
    const editor = await lumine.workspace.open(
      path.join(__dirname, "../../spec/fixtures", "sample.dat"),
    );
    const languageMode = editor.getBuffer().getLanguageMode();
    await languageMode.ready;

    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => node.parent == null);
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("program").length, 6);
  });

  it("uses a dollar sign for line comments", async () => {
    const editor = await lumine.workspace.open("model.dat");
    editor.setText("+PROG AQUA");
    editor.toggleLineCommentsForBufferRows(0, 0);
    assert.equal(editor.lineTextForBufferRow(0), "$ +PROG AQUA");
  });

  it("renders record terminators with the syntax text color", () => {
    const terminator = document.createElement("span");
    terminator.className = "syntax--sofistik syntax--punctuation syntax--terminator syntax--record";
    const textColor = document.createElement("span");
    textColor.style.color = "var(--syntax-text-color)";
    document.body.append(terminator, textColor);

    try {
      assert.equal(getComputedStyle(terminator).color, getComputedStyle(textColor).color);
    } finally {
      terminator.remove();
      textColor.remove();
    }
  });
});
