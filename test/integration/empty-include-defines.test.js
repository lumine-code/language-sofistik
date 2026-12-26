const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const CASES = [
  ["aqa.include", "aqua", "CONC NO 1 FC 30", "CONC"],
  ["dsn.include", "decreator", "DSLN NO 1 NCS 1", "DSLN"],
  ["lfd.include", "sofiload", "LC NO 1 FACT 1", "LC"],
  ["msh.include", "sofimshc", "SPT NO 1 X 0 Y 0", "SPT"],
  ["tnd.include", "tendon", "PTUV TYPE RE X 0 U 0", "PTUV"],
];

describe("SOFiSTiK inherited inline DEFINE grammar", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-sofistik");
  });

  afterEach(() => editor?.destroy());

  const rootNode = () => editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
  const scopesAt = (needle) =>
    editor
      .scopeDescriptorForBufferPosition(
        editor.getBuffer().positionForCharacterIndex(editor.getText().indexOf(needle)),
      )
      .getScopesArray();

  for (const [filename, module, record, command] of CASES) {
    it(`retains empty inline values and following ${module} records through edits and undo`, async () => {
      editor = await lumine.workspace.open(path.join(__dirname, "../../spec/fixtures", filename));
      assert.equal(editor.getGrammar().scopeName, `source.sofistik.include.${module}`);
      for (const newline of ["\n", "\r\n"]) {
        for (const ending of ["", newline]) {
          editor.setText(
            ["#define empty =", "#define second =", record, "#define eof ="].join(newline) + ending,
          );
          assert.equal(await editor.whenGrammarSettled(), true);
          const root = rootNode();
          assert.equal(root.hasError, false);
          const definitions = root.descendantsOfType("preprocessor_define_statement");
          assert.deepEqual(
            definitions.map((node) => node.childForFieldName("name").text),
            ["empty", "second", "eof"],
          );
          assert.deepEqual(
            definitions.map((node) => node.childForFieldName("value").text.trim()),
            ["=", "=", "="],
          );
          for (const node of definitions) {
            assert.equal(node.childForFieldName("value").startPosition.row, node.startPosition.row);
            assert.equal(node.childForFieldName("value").endPosition.row, node.startPosition.row);
          }
          assert.deepEqual(root.descendantsOfType("preprocessor_define_header"), []);
          assert.deepEqual(
            root.descendantsOfType("command_name").map((node) => node.text),
            [command],
          );
          assert.ok(scopesAt(command).includes("keyword.control.sofistik"));
        }
      }

      const prefix = "#define empty =";
      editor.setText(`${prefix} 'initial'\n${record}\n`);
      assert.equal(await editor.whenGrammarSettled(), true);
      editor.getBuffer().clearUndoStack();
      editor.setTextInBufferRange(
        [
          [0, prefix.length],
          [0, Infinity],
        ],
        "",
      );
      assert.equal(await editor.whenGrammarSettled(), true);
      assert.equal(rootNode().hasError, false);
      assert.equal(
        rootNode().descendantsOfType("preprocessor_define_statement")[0].childForFieldName("value")
          .text,
        "=",
      );
      assert.ok(scopesAt(command).includes("keyword.control.sofistik"));
      editor.undo();
      assert.equal(await editor.whenGrammarSettled(), true);
      assert.equal(editor.getText(), `${prefix} 'initial'\n${record}\n`);
      assert.equal(rootNode().hasError, false);
      assert.ok(scopesAt(command).includes("keyword.control.sofistik"));
    });
  }
});
