const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("sofistik conservative indentation", () => {
  let editor;
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-sofistik");
    editor = await lumine.workspace.open("indentation.dat");
    editor.update({ autoIndent: true, tabLength: 2, softTabs: true });
  });
  afterEach(() => editor.destroy());
  async function newline(source) {
    editor.setText(source);
    await editor.whenGrammarSettled();
    editor.setCursorBufferPosition([0, Infinity]);
    await editor.insertNewline();
    return editor.lineTextForBufferRow(1);
  }
  it("does not guess indentation from an unfinished construct", async () => {
    assert.equal(await newline("LOOP#i 2"), "");
  });
  it("inherits manual indentation when continuing a line", async () => {
    assert.equal(await newline("  LET#value #i"), "  ");
  });
  it("ignores structural-looking punctuation in comments", async () => {
    assert.equal(await newline("$ LOOP#i ( {"), "");
  });
});
