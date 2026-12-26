const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const INCLUDE_CASES = [
  ["aqa.include", "aqua", "CONC NO 1 FC 30", "CONC", "FC"],
  ["msh.include", "sofimshc", "SPT NO 1 X 0 Y 0", "SPT", "X"],
  ["lfd.include", "sofiload", "LC NO 1 FACT 1", "LC", "FACT"],
  ["dsn.include", "decreator", "DSLN NO 1 NCS 1", "DSLN", "NCS"],
  ["spt.include", "tendon", "PTUV TYPE RE X 0 U 0", "PTUV", "U"],
  ["tnd.include", "tendon", "PTUV TYPE RE X 0 U 0", "PTUV", "U"],
];

describe("SOFiPLUS include grammars", () => {
  const setUp = async (filename, text) => {
    const editor = await lumine.workspace.open(
      path.join(__dirname, "../../spec/fixtures", filename),
    );
    editor.setText(text);
    const languageMode = editor.getBuffer().getLanguageMode();
    await languageMode.ready;
    await languageMode.atTransactionEnd();
    return editor;
  };

  const scopesAt = (editor, text, offset = 0) => {
    const index = editor.getText().indexOf(text);
    assert.notEqual(index, -1);
    const position = editor.getBuffer().positionForCharacterIndex(index + offset);
    return editor.scopeDescriptorForBufferPosition(position).getScopesArray();
  };

  const rootNode = (editor) =>
    editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => node.parent == null);

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-sofistik");
  });

  for (const [filename, module, record, command, item] of INCLUDE_CASES) {
    it(`highlights ${filename} in ${module.toUpperCase()} without a program header`, async () => {
      for (const name of [filename, filename.toUpperCase()]) {
        const text = `$ include fragment\n${record}\n`;
        const editor = await setUp(name, text);
        assert.equal(editor.getGrammar().scopeName, `source.sofistik.include.${module}`);
        assert.equal(editor.getText(), text);

        const root = rootNode(editor);
        assert.equal(root.hasError, false);
        assert.equal(root.descendantsOfType("program").length, 0);
        assert.deepEqual(
          root.descendantsOfType("command_name").map((node) => node.text),
          [command],
        );
        const commandNode = root.descendantsOfType("command_name")[0];
        assert.equal(commandNode.startPosition.row, 1);
        assert.equal(commandNode.startPosition.column, 0);
        assert.ok(scopesAt(editor, command).includes("keyword.control.sofistik"));
        assert.ok(scopesAt(editor, ` ${item} `, 1).includes("entity.name.function.sofistik"));
        assert.ok(scopesAt(editor, "$ include").includes("comment.line.sofistik"));
        editor.destroy();
      }
    });

    it(`highlights legacy BLOCK directives without losing the ${filename} module`, async () => {
      const editor = await setUp(
        filename,
        `$BLOCK BEG1\n$BLOCK END1\n$BLOCK SET1 $ reuse\n${record}\n`,
      );
      const root = rootNode(editor);
      assert.equal(root.hasError, false);
      assert.equal(root.descendantsOfType("preprocessor_directive").length, 3);
      assert.deepEqual(
        root.descendantsOfType("command_name").map((node) => node.text),
        [command],
      );
      assert.ok(scopesAt(editor, "$BLOCK", 1).includes("entity.name.section.sofistik"));
      assert.ok(!scopesAt(editor, "$BLOCK", 1).includes("comment.line.sofistik"));
      for (const name of ["BEG1", "END1", "SET1"])
        assert.ok(scopesAt(editor, name, 1).includes("string.other.sofistik"));
      assert.ok(scopesAt(editor, "$ reuse", 1).includes("comment.line.sofistik"));
      assert.ok(scopesAt(editor, command).includes("keyword.control.sofistik"));
      assert.ok(scopesAt(editor, ` ${item} `, 1).includes("entity.name.function.sofistik"));
      editor.destroy();
    });
  }

  it("recognizes the 2027 SPTL command alongside SPT in msh.include", async () => {
    const editor = await setUp("msh.include", "SPT NO 1 X 0 Y 0\nSPTL NO 2 AREA 1\n");
    const commands = rootNode(editor).descendantsOfType("command_name");
    assert.deepEqual(
      commands.map((node) => node.text),
      ["SPT", "SPTL"],
    );
    assert.ok(scopesAt(editor, "SPTL").includes("keyword.control.sofistik"));
    assert.ok(scopesAt(editor, "AREA").includes("entity.name.function.sofistik"));
  });

  it("keeps records from another module unhighlighted", async () => {
    const editor = await setUp("aqa.include", "CONC NO 1\nSPTP TYPE P X 0\n");
    assert.ok(scopesAt(editor, "CONC").includes("keyword.control.sofistik"));
    assert.ok(!scopesAt(editor, "SPTP").includes("keyword.control.sofistik"));
    assert.ok(!scopesAt(editor, " X ", 1).includes("entity.name.function.sofistik"));
    assert.equal(rootNode(editor).hasError, false);
  });

  it("honors an explicit module header over the filename context", async () => {
    const editor = await setUp(
      "aqa.include",
      "CONC NO 1\n$PROG SOFIMSHC\nSPT NO 2 X 0\nCONC NO 3\n",
    );
    assert.ok(scopesAt(editor, "CONC NO 1").includes("keyword.control.sofistik"));
    assert.ok(scopesAt(editor, "SPT NO 2").includes("keyword.control.sofistik"));
    assert.ok(!scopesAt(editor, "CONC NO 3").includes("keyword.control.sofistik"));
    assert.equal(rootNode(editor).hasError, false);
  });

  it("preserves module context after END and through incremental edits", async () => {
    const editor = await setUp("aqa.include", "END\nCONC NO 1\nEND\nSTEE NO 2\n");
    assert.ok(scopesAt(editor, "CONC").includes("keyword.control.sofistik"));
    assert.ok(scopesAt(editor, "STEE").includes("keyword.control.sofistik"));

    editor.getBuffer().setTextInRange(
      [
        [1, 0],
        [1, 4],
      ],
      "STEE",
    );
    await editor.getBuffer().getLanguageMode().atTransactionEnd();
    assert.deepEqual(
      rootNode(editor)
        .descendantsOfType("command_name")
        .map((node) => node.text),
      ["STEE", "STEE"],
    );
    assert.equal(rootNode(editor).hasError, false);

    editor.setText("");
    await editor.getBuffer().getLanguageMode().atTransactionEnd();
    editor.setText("CONC NO 5\n");
    await editor.getBuffer().getLanguageMode().atTransactionEnd();
    assert.ok(scopesAt(editor, "CONC").includes("keyword.control.sofistik"));
  });

  it("updates module context when the include filename changes", async () => {
    const editor = await setUp("aqa.include", "CONC NO 1\nSPT NO 2 X 0\n");
    assert.ok(!scopesAt(editor, " X ", 1).includes("entity.name.function.sofistik"));
    editor.getBuffer().setPath(path.join(__dirname, "../../spec/fixtures", "msh.include"));
    const languageMode = editor.getBuffer().getLanguageMode();
    await languageMode.ready;
    await languageMode.atTransactionEnd();
    assert.equal(editor.getGrammar().scopeName, "source.sofistik.include.sofimshc");
    assert.ok(!scopesAt(editor, "CONC").includes("keyword.control.sofistik"));
    assert.ok(scopesAt(editor, "SPT").includes("keyword.control.sofistik"));
    assert.ok(scopesAt(editor, " X ", 1).includes("entity.name.function.sofistik"));
    assert.equal(editor.getText(), "CONC NO 1\nSPT NO 2 X 0\n");
  });

  it("folds control blocks and highlights values inside include fragments", async () => {
    const editor = await setUp("aqa.include", "LOOP#i 2\nCONC NO #i FC 30\nENDLOOP\n");
    assert.equal(rootNode(editor).hasError, false);
    assert.equal(editor.isFoldableAtBufferRow(0), true);
    assert.ok(scopesAt(editor, "#i", 1).includes("variable.other.sofistik"));
    assert.ok(scopesAt(editor, "30").includes("constant.numeric.sofistik"));
  });

  it("ends a SOFiLOAD include table at a variable while keeping directives transparent", async () => {
    const editor = await setUp(
      "lfd.include",
      "ACT TYPE PART SUP\n    lp_u q_1 cond\n" +
        "#INCLUDE rows.inc\n    lp_x q_1 unsi\nSTO#saved 1\nACT TYPE PART SUP\n    lp_Q q_2 excl\n",
    );
    const root = rootNode(editor);
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("program").length, 0);
    assert.equal(root.descendantsOfType("table_row").length, 3);
    const command = root.descendantsOfType("command")[0];
    const statement = root.descendantsOfType("variable_statement")[0];
    assert.equal(statement.parent.id, command.parent.id);
    assert.ok(command.endIndex <= statement.startIndex);
    assert.equal(command.descendantsOfType("preprocessor_directive").length, 1);
    const restarted = root.descendantsOfType("command")[1];
    assert.deepEqual(
      restarted.descendantsOfType("table_row").map((node) => node.text.trim()),
      ["lp_Q q_2 excl"],
    );
    assert.deepEqual(
      root.descendantsOfType("variable_keyword").map((node) => node.text),
      ["STO"],
    );
    assert.ok(scopesAt(editor, "STO#saved", 1).includes("keyword.control.sofistik"));
    assert.ok(scopesAt(editor, "#saved", 1).includes("variable.other.sofistik"));
    assert.ok(scopesAt(editor, "#INCLUDE", 1).includes("entity.name.section.sofistik"));
    assert.ok(scopesAt(editor, "rows.inc", 1).includes("string.other.sofistik"));
  });

  it("uses the ordinary grammar for other include names and extensions", async () => {
    for (const filename of ["other.include", "aqax.include", "aqa.dat"]) {
      const grammar = lumine.grammars.selectGrammar(filename, "");
      assert.equal(grammar.scopeName, "source.sofistik");
    }
    const editor = await setUp("other.include", "$PROG AQUA\nCONC NO 1\n");
    assert.ok(scopesAt(editor, "CONC").includes("keyword.control.sofistik"));
    assert.equal(rootNode(editor).hasError, false);
  });
});
