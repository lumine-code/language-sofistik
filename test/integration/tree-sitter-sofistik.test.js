const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const REGRESSION_FIXTURE = fs.readFileSync(
  path.join(__dirname, "../../spec/fixtures", "tree-sitter-regressions.dat"),
  "utf8",
);
const FLAT_PREPROCESSOR_FIXTURE = fs.readFileSync(
  path.join(__dirname, "../../spec/fixtures", "flat-preprocessor.dat"),
  "utf8",
);
const MODERN_SYNTAX_FIXTURE = fs.readFileSync(
  path.join(__dirname, "../../spec/fixtures", "modern-syntax.dat"),
  "utf8",
);

describe("SOFiSTiK Tree-sitter grammar", () => {
  let editor;
  let languageMode;

  const setUp = async (text) => {
    editor = await lumine.workspace.open();
    const buffer = editor.getBuffer();
    buffer.setText(text);
    lumine.grammars.assignLanguageMode(buffer, "source.sofistik");
    languageMode = buffer.getLanguageMode();
    await languageMode.ready;
    await languageMode.atTransactionEnd();
  };

  const scopeFor = (needle, offset = 0) => {
    const index = editor.getText().indexOf(needle);
    assert.notEqual(index, -1);
    const position = editor.getBuffer().positionForCharacterIndex(index + offset);
    return editor.scopeDescriptorForBufferPosition(position).toString();
  };

  const scopeForNode = (node, offset = 0) => {
    const position = editor.getBuffer().positionForCharacterIndex(node.startIndex + offset);
    return editor.scopeDescriptorForBufferPosition(position).toString();
  };

  const foldedBufferRanges = () =>
    editor.displayLayer.foldRangesSnapshot().map((range) => [range.start.row, range.end.row]);

  const rootNode = (targetEditor = editor) => {
    const root = targetEditor.getSyntaxNodeAtBufferPosition([0, 0], (node) => node.parent == null);
    assert.notEqual(root, null);
    return root;
  };

  const expectNoSyntaxError = async (targetEditor = editor) => {
    await targetEditor.getBuffer().getLanguageMode().atTransactionEnd();
    assert.equal(rootNode(targetEditor).hasError, false);
  };

  const expectOrphanRowError = (row) => {
    const root = rootNode();
    const errors = root.descendantsOfType("ERROR");
    assert.equal(root.hasError, true);
    assert.ok(errors.length > 0);
    for (const error of errors) {
      assert.equal(error.startPosition.row, row);
      assert.equal(error.endPosition.row, row);
    }
  };

  const expectFoldableRows = (foldableRows, otherRows) => {
    for (const row of foldableRows) assert.equal(editor.isFoldableAtBufferRow(row), true);
    for (const row of otherRows) assert.equal(editor.isFoldableAtBufferRow(row), false);
  };

  const expectFoldAt = (row, expectedRange) => {
    editor.unfoldAll();
    editor.foldBufferRow(row);
    assert.deepEqual(foldedBufferRanges(), [expectedRange]);
  };

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-sofistik");
  });

  it("highlights 2026 COMPOSITE and 2027 SLAB records in the same file", async () => {
    await setUp(
      "+PROG COMPOSITE\nMLAW MODE AUTO\nRREF LCR 2\nEND\n" +
        "+PROG SLAB\nTASK TYPE DEFL\nSTIF TYPE SEFF\nEND\n",
    );
    await expectNoSyntaxError();
    assert.ok(scopeFor("SLAB").includes("support.class.sofistik"));
    for (const command of ["MLAW", "RREF", "TASK", "STIF"])
      assert.ok(scopeFor(command).includes("keyword.control.sofistik"));
    for (const item of ["MODE", "LCR", "TYPE"])
      assert.ok(scopeFor(item).includes("entity.name.function.sofistik"));
    assert.ok(!scopeFor("DEFL").includes("keyword.control.sofistik"));
  });

  it("highlights continuation markers on every line of a module-free include fragment", async () => {
    const source = "del#n2s ; sto#n2s 0 $$\n0 $$\n0 $$\n0 $$\n";
    await setUp(source);
    await expectNoSyntaxError();
    assert.equal(rootNode().descendantsOfType("program").length, 0);
    const markers = rootNode().descendantsOfType(["comment", "continuation"]);
    assert.deepEqual(
      markers.map((node) => node.text),
      ["$$", "$$", "$$", "$$"],
    );
    for (const marker of markers) {
      assert.ok(scopeForNode(marker).includes("comment.line.sofistik"));
      assert.ok(scopeForNode(marker, 1).includes("comment.line.sofistik"));
    }

    editor.getBuffer().setTextInRange(
      [
        [1, 2],
        [1, 4],
      ],
      "$ comment",
    );
    await expectNoSyntaxError();
    assert.ok(scopeFor("$ comment").includes("comment.line.sofistik"));
    for (const marker of rootNode().descendantsOfType(["comment", "continuation"])) {
      assert.ok(scopeForNode(marker).includes("comment.line.sofistik"));
    }
  });

  it("highlights headerless load-case strings independently of trailing comments", async () => {
    const records = [
      "LC 50010 TYPE \"G_1 \" CST 10 REF 'PART' SUP PERM",
      "LC 50011 TYPE \"P_0 \" CST 11 REF 'PART' SUP PERM $ prestress",
      "LC 50012 TYPE \"C_1 \" CST 12 REF 'PART' SUP PERM ! permanent",
      "LC 50013 TYPE \"$ ! // #literal\" REF 'plain $ ! // #value'",
    ];
    for (const newline of ["\n", "\r\n"]) {
      for (const finalNewline of ["", newline]) {
        await setUp(records.join(newline) + finalNewline);
        await expectNoSyntaxError();
        const root = rootNode();
        assert.equal(root.descendantsOfType("program").length, 0);
        assert.equal(root.descendantsOfType("module_name").length, 0);
        assert.equal(root.descendantsOfType("command_name").length, 0);
        assert.equal(root.descendantsOfType("invalid_command").length, 0);
        assert.equal(root.descendantsOfType("ignored_text").length, 0);
        assert.equal(root.descendantsOfType("unscoped_record").length, 4);
        const strings = root.descendantsOfType("string");
        assert.deepEqual(
          strings.map((node) => node.text),
          [
            '"G_1 "',
            "'PART'",
            '"P_0 "',
            "'PART'",
            '"C_1 "',
            "'PART'",
            '"$ ! // #literal"',
            "'plain $ ! // #value'",
          ],
        );
        for (const string of strings) {
          const scope = string.text.startsWith('"')
            ? "string.double.sofistik"
            : "string.single.sofistik";
          for (const offset of [0, 1, string.text.length - 1]) {
            assert.ok(scopeForNode(string, offset).includes(scope));
            assert.ok(!scopeForNode(string, offset).includes("comment.line.sofistik"));
          }
        }
        assert.deepEqual(
          root.descendantsOfType("comment").map((node) => node.text),
          ["$ prestress", "! permanent"],
        );
        for (const comment of root.descendantsOfType("comment")) {
          assert.ok(scopeForNode(comment, 1).includes("comment.line.sofistik"));
        }
      }
    }
  });

  it("highlights quoted values at the start of a module-free record", async () => {
    await setUp("'single $ ! // #literal'; \"double $ ! // #literal\"");
    await expectNoSyntaxError();
    const root = rootNode();
    assert.equal(root.descendantsOfType("unscoped_record").length, 2);
    assert.equal(root.descendantsOfType("ignored_text").length, 0);
    assert.equal(root.descendantsOfType("comment").length, 0);
    assert.equal(root.descendantsOfType("command_name").length, 0);
    assert.ok(scopeFor("'single", 1).includes("string.single.sofistik"));
    assert.ok(scopeFor('"double', 1).includes("string.double.sofistik"));
  });

  it("retains headerless string scopes while comments and closing quotes are edited", async () => {
    const firstRecord = "LC 50010 TYPE \"G_1 \" REF 'PART'";
    await setUp(firstRecord + " $ comment\nLC 50011 TYPE \"C_1 \" REF 'NEXT'");
    const buffer = editor.getBuffer();
    const expectScopes = async () => {
      await expectNoSyntaxError();
      assert.equal(rootNode().descendantsOfType("program").length, 0);
      assert.equal(rootNode().descendantsOfType("command_name").length, 0);
      assert.ok(scopeFor('"G_1 "', 1).includes("string.double.sofistik"));
      assert.ok(scopeFor("'PART", 1).includes("string.single.sofistik"));
      assert.ok(scopeFor('"C_1 "', 1).includes("string.double.sofistik"));
      assert.ok(scopeFor("'NEXT'", 1).includes("string.single.sofistik"));
    };
    await expectScopes();
    buffer.delete([
      [0, firstRecord.length],
      [0, Infinity],
    ]);
    await expectScopes();
    assert.equal(rootNode().descendantsOfType("comment").length, 0);
    buffer.delete([
      [0, firstRecord.length - 1],
      [0, firstRecord.length],
    ]);
    await expectScopes();
    assert.deepEqual(
      rootNode()
        .descendantsOfType("unterminated_single_quoted_string")
        .map((node) => node.text),
      ["'PART"],
    );
    buffer.insert([0, firstRecord.length - 1], "'");
    await expectScopes();
    assert.equal(rootNode().descendantsOfType("unterminated_single_quoted_string").length, 0);
    buffer.insert([0, firstRecord.length], " $ comment");
    await expectScopes();
    assert.ok(scopeFor("$ comment", 1).includes("comment.line.sofistik"));
  });

  it("builds nested program, command, record, and item nodes", async () => {
    await setUp("+PROG SOFIMSHA\nNODE 1 X 0 Y 0\n  2 X 1 Y 0\nEND\n");

    await expectNoSyntaxError();
    const program = rootNode().descendantsOfType("program")[0];
    const header = program.childForFieldName("header");
    const command = program.descendantsOfType("command")[0];
    assert.equal(header.childForFieldName("module").text, "SOFIMSHA");
    assert.equal(command.childForFieldName("name").text, "NODE");
    assert.equal(command.descendantsOfType("implicit_record").length, 1);
    assert.deepEqual(
      command.descendantsOfType("item_name").map((node) => node.text),
      ["X", "Y", "X", "Y"],
    );
  });

  it("keeps STO definitions highlighted after an ACT table", async () => {
    await setUp(
      "+prog sofiload\n" +
        "head acts\n" +
        "act type part sup gamu gamf gama psi0 psi1 psi2 titl\n" +
        "    lp_u q_1 cond 1.35 0.00 1.00 0.40 0.40 0.00 'live:u-z'\n" +
        "    lp_x q_1 unsi 1.35 0.00 1.00 0.40 0.40 0.00 'live:u-x'\n" +
        "    lp_Q q_2 excl 1.35 0.00 1.00 0.00 0.00 0.00 'live:Q-z'\n" +
        "    lp_p q_4 excl 1.35 0.00 1.00 0.00 0.00 0.00 'live:ped'\n" +
        "sto#D_f 0.21 ! grubość płyty betonowej\n" +
        "sto#B_1 -1.175 ! lewy krawężnik względem osi\n" +
        "sto#B_2 +1.175 ! prawy krawężnik względem osi\n" +
        "sto#L_1 0.000 ! początek trasy przejazdu\n" +
        "sto#L_2 25.100 ! koniec trasy przejazdu\n" +
        "end\n",
    );

    await expectNoSyntaxError();
    const root = rootNode();
    assert.equal(root.descendantsOfType("table_definition").length, 1);
    assert.equal(root.descendantsOfType("table_row").length, 4);
    const act = root
      .descendantsOfType("command")
      .find((node) => node.childForFieldName("name").text === "act");
    const statements = root.descendantsOfType("variable_statement");
    assert.equal(act.descendantsOfType("variable_statement").length, 0);
    assert.ok(act.endIndex <= statements[0].startIndex);
    for (const statement of statements) assert.equal(statement.parent.id, act.parent.id);
    const keywords = root.descendantsOfType("variable_keyword");
    assert.deepEqual(
      keywords.map((node) => node.text),
      ["sto", "sto", "sto", "sto", "sto"],
    );
    for (const keyword of keywords) {
      assert.ok(scopeForNode(keyword, 1).includes("keyword.control.sofistik"));
    }
    for (const variable of ["#D_f", "#B_1", "#B_2", "#L_1", "#L_2"]) {
      assert.ok(scopeFor(variable, 1).includes("variable.other.sofistik"));
    }
    assert.ok(scopeFor("type", 1).includes("entity.name.function.sofistik"));
    assert.ok(scopeFor("1.35", 1).includes("constant.numeric.sofistik"));
    assert.ok(scopeFor("'live:u-z'", 1).includes("string.single.sofistik"));
  });

  it("ends a table at each variable command and requires an explicit new table header", async () => {
    await setUp("");
    for (const source of [
      "LeT#saved 1",
      "sTo #saved 2",
      "RCL#saved",
      "DEL #saved",
      "PRT#saved",
      "DBG #saved",
    ]) {
      editor.setText(
        "+PROG SOFILOAD\nACT TYPE PART SUP TITL\n" +
          "    lp_u q_1 cond STO\n    STO q_1 cond plain\n    let q_1 unsi plain\n" +
          `    ${source};\n` +
          "ACT TYPE PART SUP\n    lp_Q q_2 excl\nLC 1 TYPE NONE\nEND\n",
      );
      await expectNoSyntaxError();
      const root = rootNode();
      const commands = root.descendantsOfType("command");
      const command = commands[0];
      const statement = root.descendantsOfType("variable_statement")[0];
      const keyword = statement.childForFieldName("keyword");
      assert.equal(keyword.text.toUpperCase(), source.slice(0, 3).toUpperCase());
      assert.ok(scopeForNode(keyword, 1).includes("keyword.control.sofistik"));
      assert.equal(statement.parent.id, command.parent.id);
      assert.ok(command.endIndex <= statement.startIndex);
      assert.equal(command.descendantsOfType("variable_statement").length, 0);
      assert.deepEqual(
        command.descendantsOfType("table_row").map((node) => node.text.trim()),
        ["lp_u q_1 cond STO", "STO q_1 cond plain", "let q_1 unsi plain"],
      );
      assert.deepEqual(
        commands[1].descendantsOfType("table_row").map((node) => node.text.trim()),
        ["lp_Q q_2 excl"],
      );
      for (const value of ["STO q_1", "let q_1"]) {
        assert.ok(!scopeFor(value, 1).includes("keyword.control.sofistik"));
      }
      assert.ok(scopeFor("LC 1", 1).includes("keyword.control.sofistik"));
    }
  });

  it("recognizes commands, control, preprocessing, and CDB statements after tables", async () => {
    await setUp("");
    const boundaries = [
      ["    LOOP#i 2\n    ENDLOOP\n", "loop_block", "LOOP#i", "keyword.control.sofistik"],
      ["    IF 1\n    ENDIF\n", "if_block", "IF 1", "keyword.control.sofistik"],
      ["    #IF 1\n    #ENDIF\n", "preprocessor_if_header", "#IF", "entity.name.section.sofistik"],
      [
        "    #DEFINE value = 1\n",
        "preprocessor_define_statement",
        "#DEFINE",
        "entity.name.section.sofistik",
      ],
      ["    @KEY SECRET\n", "cdb_statement", "@KEY", "keyword.control.sofistik"],
      ["    LC 7 TYPE NONE\n", "command", "LC 7", "keyword.control.sofistik"],
    ];
    for (const [source, type, needle, scope] of boundaries) {
      editor.setText(
        "+PROG SOFILOAD\nACT TYPE PART SUP\n    lp_u q_1 cond\n" + source + "LC 1 TYPE NONE\nEND\n",
      );
      await expectNoSyntaxError();
      const root = rootNode();
      assert.equal(root.descendantsOfType("table_row").length, 1);
      assert.ok(root.descendantsOfType(type).length > 0);
      assert.ok(scopeFor(needle, 1).includes(scope));
      assert.ok(scopeFor("LC 1", 1).includes("keyword.control.sofistik"));
    }
  });

  it("highlights INCLUDE and UNDEF directives between and after table rows", async () => {
    await setUp(
      "+PROG SOFILOAD\nACT TYPE PART SUP\n" +
        "    lp_u q_1 cond\n    #include rows.inc\n" +
        "    lp_x q_1 unsi\n    #undef macro\n" +
        "    STO#remaining 1\nEND\n",
    );

    await expectNoSyntaxError();
    const root = rootNode();
    const command = root.descendantsOfType("command")[0];
    assert.equal(command.descendantsOfType("table_definition").length, 1);
    assert.deepEqual(
      command.descendantsOfType("table_row").map((node) => node.text.trim()),
      ["lp_u q_1 cond", "lp_x q_1 unsi"],
    );
    assert.deepEqual(
      command
        .descendantsOfType("preprocessor_directive")
        .map((node) => node.childForFieldName("keyword").text.toUpperCase()),
      ["#INCLUDE", "#UNDEF"],
    );
    for (const directive of ["#include", "#undef"]) {
      assert.ok(scopeFor(directive, 1).includes("entity.name.section.sofistik"));
    }
    for (const argument of ["rows.inc", "macro"]) {
      assert.ok(scopeFor(argument, 1).includes("string.other.sofistik"));
    }
    assert.ok(scopeFor("STO#remaining", 1).includes("keyword.control.sofistik"));
    const statement = root.descendantsOfType("variable_statement")[0];
    assert.equal(statement.parent.id, command.parent.id);
    assert.ok(command.endIndex <= statement.startIndex);
  });

  it("preserves variable highlighting when an ACT header becomes and stops being tabular", async () => {
    await setUp(
      "+PROG SOFILOAD\nACT TYPE 'G'\n    lp_u q_1 cond\n" + "STO#saved 1\n    lp_x q_1 unsi\nEND\n",
    );
    const buffer = editor.getBuffer();
    for (const header of ["ACT TYPE PART SUP", "ACT TYPE 'G'", "ACT TYPE PART SUP"]) {
      buffer.setTextInRange(
        [
          [1, 0],
          [1, Infinity],
        ],
        header,
      );
      await languageMode.atTransactionEnd();
      const root = rootNode();
      const isTable = header === "ACT TYPE PART SUP";
      if (isTable) expectOrphanRowError(4);
      else await expectNoSyntaxError();
      assert.equal(root.descendantsOfType("table_definition").length, isTable ? 1 : 0);
      assert.equal(root.descendantsOfType("table_row").length, isTable ? 1 : 0);
      if (isTable) {
        const command = root.descendantsOfType("command")[0];
        const statement = root.descendantsOfType("variable_statement")[0];
        assert.equal(statement.parent.id, command.parent.id);
        assert.ok(command.endIndex <= statement.startIndex);
      }
      assert.deepEqual(
        root.descendantsOfType("variable_keyword").map((node) => node.text),
        ["STO"],
      );
      assert.ok(scopeFor("STO#saved", 1).includes("keyword.control.sofistik"));
      assert.ok(scopeFor("#saved", 1).includes("variable.other.sofistik"));
    }
  });

  it("updates table boundaries after inserting and removing a variable statement", async () => {
    await setUp("+PROG SOFILOAD\nACT TYPE PART SUP\n    lp_u q_1 cond\n    lp_x q_1 unsi\nEND\n");
    const buffer = editor.getBuffer();
    for (const keyword of ["STO#saved 1", "LET #saved 1"]) {
      buffer.insert([3, 0], keyword + "\n");
      await languageMode.atTransactionEnd();
      let root = rootNode();
      expectOrphanRowError(4);
      const command = root.descendantsOfType("command")[0];
      const statement = root.descendantsOfType("variable_statement")[0];
      assert.equal(root.descendantsOfType("table_row").length, 1);
      assert.equal(statement.parent.id, command.parent.id);
      assert.ok(command.endIndex <= statement.startIndex);
      assert.ok(scopeFor(keyword, 1).includes("keyword.control.sofistik"));
      assert.ok(!scopeFor("lp_x", 1).includes("keyword.control.sofistik"));
      assert.ok(!scopeFor("lp_x", 1).includes("entity.name.function.sofistik"));

      buffer.delete([
        [3, 0],
        [4, 0],
      ]);
      await expectNoSyntaxError();
      root = rootNode();
      assert.deepEqual(
        root.descendantsOfType("table_row").map((node) => node.text.trim()),
        ["lp_u q_1 cond", "lp_x q_1 unsi"],
      );
      assert.equal(root.descendantsOfType("variable_statement").length, 0);
    }
  });

  it("applies SOFiSTiK scopes without decorating parser recovery nodes", async () => {
    await setUp("@ SOFiSTiK 2026\n+PROG AQUA\nCONC NO 1\nEND\n+PROG UNKNOWN\nEND\n");

    assert.ok(
      editor.scopeDescriptorForBufferPosition([0, 3]).toString().includes("meta.version.sofistik"),
    );
    assert.ok(
      editor.scopeDescriptorForBufferPosition([1, 1]).toString().includes("support.class.sofistik"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([2, 1])
        .toString()
        .includes("keyword.control.sofistik"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([2, 6])
        .toString()
        .includes("entity.name.function.sofistik"),
    );
    assert.ok(
      !editor
        .scopeDescriptorForBufferPosition([4, 7])
        .toString()
        .includes("invalid.illegal.sofistik"),
    );
  });

  it("highlights executable module aliases with their schema commands", async () => {
    await setUp(
      "+prog dbmerg\nhead Copy results\ncdb from 1\nend\n" +
        "+prog star2\nbeme am1 1\nend\n" +
        "+prog tunars\ngeo no 1\nend\n",
    );

    await expectNoSyntaxError();
    const root = rootNode();
    assert.equal(root.descendantsOfType("invalid_module").length, 0);
    assert.equal(root.descendantsOfType("invalid_command").length, 0);

    const modules = root.descendantsOfType("module_name");
    assert.deepEqual(
      modules.map((node) => node.text.toUpperCase()),
      ["DBMERG", "STAR2", "TUNARS"],
    );
    for (const module of modules) {
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition(module.startPosition)
          .toString()
          .includes("support.class.sofistik"),
      );
    }

    const commands = root.descendantsOfType("command_name");
    assert.deepEqual(
      commands.map((node) => node.text.toUpperCase()),
      ["HEAD", "CDB", "BEME", "GEO"],
    );
    for (const command of commands) {
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition(command.startPosition)
          .toString()
          .includes("keyword.control.sofistik"),
      );
    }
  });

  it("highlights TEMPLATE commands and END records", async () => {
    await setUp("+PROG TEMPLATE\nHEAD variables\nEND\n");

    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([1, 1])
        .toString()
        .includes("keyword.control.sofistik"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([2, 1])
        .toString()
        .includes("keyword.control.sofistik"),
    );
  });

  it("keeps incomplete and unknown command words plain while typing", async () => {
    await setUp("\n+prog sofiload\n");
    const buffer = editor.getBuffer();

    for (const word of ["h", "he", "hea", "head", "hea", "unknown"]) {
      buffer.setTextInRange(
        [
          [2, 0],
          [2, Infinity],
        ],
        word,
      );
      await languageMode.atTransactionEnd();

      for (let column = 0; column < word.length; column++) {
        const scope = editor.scopeDescriptorForBufferPosition([2, column]).toString();
        assert.ok(!scope.includes("string."));
        assert.equal(scope.includes("keyword.control.sofistik"), word === "head");
      }
    }

    for (const suffix of ["\n", "\nend\n"]) {
      buffer.setText(`+prog sofiload\nhea${suffix}`);
      await languageMode.atTransactionEnd();
      assert.ok(!scopeFor("hea", 1).includes("string."));
      assert.ok(!scopeFor("hea", 1).includes("keyword.control.sofistik"));
    }
  });

  it("highlights names in DEFINE and UNDEF directives", async () => {
    await setUp(
      "#DEFINE block_name\n#ENDDEF\n#DEFINE value_name = 1\n" +
        "#UNDEF block_name value_name\n#DEFINE partial_name",
    );

    await expectNoSyntaxError();
    const names = rootNode().descendantsOfType("preprocessor_name");
    assert.deepEqual(
      names.map((node) => node.text),
      ["block_name", "value_name", "block_name", "value_name", "partial_name"],
    );
    for (const name of names) {
      assert.ok(scopeForNode(name, 1).includes("string.other.sofistik"));
    }
  });

  it("highlights legacy BLOCK directives while preserving table rows and trailing comments", async () => {
    await setUp(
      "+PROG ASE\n" +
        "$BLOCK BEG1\nLET#1 5\n$BLOCK END1\n" +
        "GRP NO FACS\n1 1.0\n  $block set1 $ reuse saved input\n2 0.5\nEND\n",
    );

    await expectNoSyntaxError();
    const directives = rootNode().descendantsOfType("preprocessor_directive");
    assert.equal(directives.length, 3);
    for (const directive of directives) {
      const keyword = directive.childForFieldName("keyword");
      const argument = directive.childForFieldName("argument");
      assert.equal(keyword.text.toUpperCase(), "$BLOCK");
      assert.ok(scopeForNode(keyword, 1).includes("entity.name.section.sofistik"));
      assert.ok(!scopeForNode(keyword, 1).includes("comment.line.sofistik"));
      assert.ok(scopeForNode(argument, 1).includes("string.other.sofistik"));
      assert.ok(!scopeForNode(argument, 1).includes("comment.line.sofistik"));
    }
    assert.ok(scopeFor("$ reuse saved input", 2).includes("comment.line.sofistik"));
    const group = rootNode()
      .descendantsOfType("command")
      .find((node) => node.childForFieldName("name").text === "GRP");
    assert.deepEqual(
      group.descendantsOfType("table_row").map((node) => node.text.trim()),
      ["1 1.0", "2 0.5"],
    );
  });

  it("keeps ordinary dollar comments and BLOCK-like command text separate from directives", async () => {
    await setUp(
      "$BLOCK note\n$BLOCK SETname\n$BLOCK SET1extra\n$ BLOCK SET1\n" +
        "+SYS echo $BLOCK SET1\n+PROG TEMPLATE\nHEAD '$BLOCK SET1'\nEND\n",
    );

    await expectNoSyntaxError();
    assert.equal(rootNode().descendantsOfType("preprocessor_directive").length, 0);
    assert.ok(scopeFor("$BLOCK note", 1).includes("comment.line.sofistik"));
    assert.ok(scopeFor("$BLOCK SETname", 1).includes("comment.line.sofistik"));
    assert.ok(scopeFor("$BLOCK SET1extra", 1).includes("comment.line.sofistik"));
    assert.ok(scopeFor("$ BLOCK SET1", 1).includes("comment.line.sofistik"));
    assert.ok(scopeFor("echo $BLOCK", 6).includes("string.unquoted.sofistik"));
    assert.ok(scopeFor("'$BLOCK SET1'", 2).includes("string.single.sofistik"));
  });

  it("treats program options as comments and enum-like values as plain text", async () => {
    await setUp("+PROG TENDON URS:9\nAXES VAL3 11 KIND QUAD\nAXES VAL3 12 quad\nEND\n");

    await expectNoSyntaxError();
    assert.ok(scopeFor("+PROG", 1).includes("support.class.sofistik"));
    assert.ok(scopeFor("TENDON", 1).includes("support.class.sofistik"));
    assert.ok(scopeFor("URS:9", 1).includes("comment.other.sofistik"));
    for (const value of ["QUAD", "quad"]) {
      assert.ok(!scopeFor(value, 1).includes("constant.other.sofistik"));
    }
  });

  it("inherits localized PAGE commands and items in every program scope", async () => {
    await setUp(
      "$PROG ASE\n#DEFINE ASE_CTRL\nPAGE UNII 0\n#ENDDEF\n" +
        "$PROG AQB\n#DEFINE AQB_CTRL\nSEIT UNIE 0\n#ENDDEF\n",
    );

    await expectNoSyntaxError();
    assert.equal(rootNode().descendantsOfType("invalid_command").length, 0);
    for (const command of ["PAGE", "SEIT"]) {
      assert.ok(scopeFor(command, 1).includes("keyword.control.sofistik"));
    }
    for (const item of ["UNII", "UNIE"]) {
      assert.ok(scopeFor(item, 1).includes("entity.name.function.sofistik"));
    }
  });

  it("highlights complete CADINP scalars separately from units and separators", async () => {
    await setUp(
      "+PROG SOFIMSHC\n" +
        "SPT NO 1 X -156.[mm] Y 1.E-03[m] Z +.25e+2[cm]\n" +
        "LET#values 155., -157., 1E+3,-2e-3[Pa]\n" +
        "LET#size ( 158.[N/mm²] ) (-159.) 160.[°C] 161.[%] 162.[d]\n" +
        "LET#other 1.5E-2*4 (2.5+3.) #(-8.1) -11.,12., 13.\n" +
        'HEAD "163.[mm]" ! 164.[mm]\n' +
        "END\n",
    );
    await expectNoSyntaxError();

    const expectScope = (values, scope) => {
      for (const value of values) {
        for (let offset = 0; offset < value.length; offset++) {
          assert.ok(scopeFor(value, offset).includes(scope), value);
        }
      }
    };
    expectScope(
      ["-156.", "1.E-03", "+.25e+2", "155.", "-157.", "1E+3", "-2e-3", "158.", "-159.", "-11.,12."],
      "constant.numeric.sofistik",
    );
    expectScope(
      ["[mm]", "[m]", "[cm]", "[Pa]", "[N/mm²]", "[°C]", "[%]", "[d]"],
      "constant.other.sofistik",
    );
    for (const [value, offset] of [
      ["-157.,", 5],
      ["( 158.", 1],
      ["1.5E-2*4", 6],
      ["2.5+3.", 3],
      ["-8.1", 1],
      ["163.", 0],
      ["164.", 0],
    ]) {
      assert.ok(!scopeFor(value, offset).includes("constant.numeric.sofistik"), value);
    }
    for (const value of ["163.[mm]", "164.[mm]"]) {
      assert.ok(!scopeFor(value, 5).includes("constant.other.sofistik"));
    }
  });

  it("does not assign a function scope to a complete expression", async () => {
    await setUp(
      "+PROG SOFILOAD\nLC 1\nLINE QGRP 'PP' TYPE PG P 1.51*(#p_z3+0.36*0.06*26)[N/m] X1 0 X2 1\nEND\n",
    );

    await expectNoSyntaxError();
    assert.ok(!scopeFor("(#p_z3", 0).includes("entity.name.function.sofistik"));
    assert.ok(!scopeFor("+0.36", 0).includes("entity.name.function.sofistik"));
    assert.ok(scopeFor("[N/m]", 1).includes("constant.other.sofistik"));
  });

  it("highlights complete quoted TITL values after an equals sign", async () => {
    await setUp(
      "+PROG AQB\n" +
        'COMB EXTR MAX TITL="Sum_11 G1 activating new"\n' +
        "COMB EXTR MAX TITL='Sum_12 G2 activating old'\n" +
        "END\n",
    );

    await expectNoSyntaxError();
    const strings = rootNode().descendantsOfType("string");
    assert.deepEqual(
      strings.map((node) => node.text),
      ['"Sum_11 G1 activating new"', "'Sum_12 G2 activating old'"],
    );

    for (const [value, expectedScope] of [
      ['"Sum_11 G1 activating new"', "string.double.sofistik"],
      ["'Sum_12 G2 activating old'", "string.single.sofistik"],
    ]) {
      for (const offset of [0, 1, value.length - 1]) {
        assert.ok(scopeFor(value, offset).includes(expectedScope));
      }
    }
  });

  it("highlights comma-separated strings and punctuated item names", async () => {
    await setUp(
      "+PROG TEMPLATE\n" +
        "LET#literal 'Literal0','Literal1'\n" +
        "END\n" +
        "+PROG AQUA\n" +
        "SMAT NO 111 P+ 1 P- -1\n" +
        "END\n",
    );

    await expectNoSyntaxError();
    assert.ok(scopeFor("'Literal0'", 1).includes("string.single.sofistik"));
    assert.ok(scopeFor("'Literal1'", 1).includes("string.single.sofistik"));
    assert.ok(scopeFor("P+", 1).includes("entity.name.function.sofistik"));
    assert.ok(scopeFor("P-", 1).includes("entity.name.function.sofistik"));
  });

  it("highlights record terminators but not semicolons inside strings or comments", async () => {
    await setUp("+PROG AQUA\nHEAD 'a;b'; HEAD next ! comment ; remains text\nEND\n");

    await expectNoSyntaxError();
    const source = editor.getText();
    const scopeAtIndex = (index) =>
      editor
        .scopeDescriptorForBufferPosition(editor.getBuffer().positionForCharacterIndex(index))
        .toString();
    const terminatorScope = scopeAtIndex(source.indexOf("';") + 1);
    const stringScope = scopeAtIndex(source.indexOf("a;b") + 1);
    const commentScope = scopeAtIndex(source.indexOf("; remains"));

    assert.ok(terminatorScope.includes("punctuation.terminator.record.sofistik"));
    assert.ok(stringScope.includes("string.single.sofistik"));
    assert.ok(!stringScope.includes("punctuation.terminator.record.sofistik"));
    assert.ok(commentScope.includes("comment.line.sofistik"));
    assert.ok(!commentScope.includes("punctuation.terminator.record.sofistik"));
  });

  it("highlights continuation comments", async () => {
    await setUp("+PROG AQUA\nHEAD first $$ continued note\nEND\n");

    await expectNoSyntaxError();
    assert.ok(scopeFor("$$ continued note", 1).includes("comment.line.sofistik"));
  });

  it("highlights SYS inside and outside a flat preprocessor condition", async () => {
    await setUp(
      "#IF #copy_enabled\n+SYS wait copy 'inside.dat' 'inside-copy.dat'\n#ENDIF\n+SYS wait copy \"outside.dat\" \"outside-copy.dat\"\n",
    );

    await expectNoSyntaxError();
    assert.equal(rootNode().descendantsOfType("sys_statement").length, 2);
    assert.ok(scopeFor("#IF", 1).includes("entity.name.section.sofistik"));
    assert.ok(scopeFor("#copy_enabled", 1).includes("variable.other.sofistik"));
    assert.ok(scopeFor("+SYS", 1).includes("support.class.sofistik"));
    assert.ok(scopeFor('SYS wait copy "outside.dat"', 1).includes("support.class.sofistik"));
    assert.ok(scopeFor("'inside.dat'", 1).includes("string.single.sofistik"));
    assert.ok(scopeFor('"outside.dat"', 1).includes("string.double.sofistik"));
  });

  it("highlights an APPLY sigil and its interpolated string argument", async () => {
    await setUp('+APPLY "$(project)_csm.dat"\n');

    await expectNoSyntaxError();
    assert.equal(rootNode().descendantsOfType("apply_statement").length, 1);
    assert.ok(scopeFor("+APPLY", 1).includes("support.class.sofistik"));
    assert.ok(scopeFor('"$(project)_csm.dat"', 0).includes("string.double.sofistik"));
    assert.ok(scopeFor("$(project)", 2).includes("variable.other.sofistik"));
  });

  it("highlights SYS command text without interpreting shell characters as CADINP", async () => {
    await setUp(
      "$ Clean file folder:\n" +
        "+sys del $(project).$d?\n" +
        "*SYS echo NODE 123 #shell !literal //literal; echo done\n",
    );

    await expectNoSyntaxError();
    assert.equal(rootNode().descendantsOfType("sys_statement").length, 2);
    assert.deepEqual(
      rootNode()
        .descendantsOfType("comment")
        .map((node) => node.text),
      ["$ Clean file folder:"],
    );
    for (const text of ["del", "$d?", "NODE", "123", "#shell", "!literal", "//literal", "done"]) {
      const scope = scopeFor(text);
      assert.ok(scope.includes("string.unquoted.sofistik"));
      assert.ok(!scope.includes("comment.line.sofistik"));
      assert.ok(!scope.includes("constant.numeric.sofistik"));
    }
    assert.ok(scopeFor("+sys", 1).includes("support.class.sofistik"));
    assert.ok(scopeFor("*SYS", 1).includes("support.class.sofistik"));
    assert.ok(scopeFor("$(project)", 2).includes("variable.other.sofistik"));
  });

  it("highlights an unquoted APPLY filename while retaining its trailing comment", async () => {
    await setUp("+APPLY $(project)_csm.dat $ generated input\n");

    await expectNoSyntaxError();
    assert.ok(scopeFor("+APPLY", 1).includes("support.class.sofistik"));
    assert.ok(scopeFor("_csm.dat").includes("string.unquoted.sofistik"));
    assert.ok(scopeFor("$(project)", 2).includes("variable.other.sofistik"));
    assert.ok(scopeFor("$ generated input", 1).includes("comment.line.sofistik"));
  });

  it("highlights dollar variables but leaves bare hash names literal inside strings", async () => {
    await setUp(
      "+PROG ASE\n" +
        'CTRL ASE TEXT "$(asetxt1)"\n' +
        "CTRL ASE TEXT '$(asetxt2)'\n" +
        'CTRL ASE TEXT "#plain"\n' +
        "END\n",
    );

    await expectNoSyntaxError();
    assert.ok(scopeFor("$(asetxt1)", 2).includes("variable.other.sofistik"));
    assert.ok(scopeFor("$(asetxt2)", 2).includes("variable.other.sofistik"));
    assert.ok(scopeFor('"$(asetxt1)"', 0).includes("string.double.sofistik"));
    assert.ok(scopeFor("'$(asetxt2)'", 0).includes("string.single.sofistik"));
    assert.ok(scopeFor('"#plain"', 1).includes("string.double.sofistik"));
    assert.ok(!scopeFor('"#plain"', 1).includes("variable.other.sofistik"));
  });

  it("highlights the whole formatted value as a variable inside a quoted label", async () => {
    await setUp(
      "+PROG SOFIMSHA\nrset 'C#(#i+1)'\n" + 'HEAD "A#(R1,9.1)#(SQR(#a(#i+2)*1.5E-3), 8.3)B"\nEND\n',
    );
    await expectNoSyntaxError();
    const values = rootNode().descendantsOfType("formatted_value");
    assert.deepEqual(
      values.map((node) => node.text),
      ["#(#i+1)", "#(R1,9.1)", "#(SQR(#a(#i+2)*1.5E-3), 8.3)"],
    );
    for (const value of values) {
      for (let offset = 0; offset < value.text.length; offset++) {
        assert.ok(scopeForNode(value, offset).includes("variable.other.sofistik"));
      }
    }
    assert.ok(scopeFor("'C", 1).includes("string.single.sofistik"));
    assert.ok(!scopeFor("'C", 1).includes("variable.other.sofistik"));
    assert.ok(scopeFor('B"').includes("string.double.sofistik"));
    assert.ok(!scopeFor('B"').includes("variable.other.sofistik"));
  });

  it("keeps closed quotes and following record arguments separate from incomplete substitutions", async () => {
    await setUp("");
    for (const quote of ["'", '"']) {
      const value = `${quote}cost $(missing${quote}`;
      editor.setText(`+PROG AQUA\nHEAD ${value} outside 7 (1); HEAD next\nEND\n`);
      await expectNoSyntaxError();
      const root = rootNode();
      assert.deepEqual(root.descendantsOfType("dollar_variable"), []);
      assert.deepEqual(root.descendantsOfType("unterminated_string"), []);
      assert.deepEqual(
        root.descendantsOfType("command_name").map((node) => node.text),
        ["HEAD", "HEAD"],
      );
      const record = root.descendantsOfType("command")[0].childForFieldName("record");
      assert.deepEqual(
        record.namedChildren.map((node) => node.type),
        ["string", "bare_value", "number", "parenthesized_expression"],
      );
      const string = record.namedChild(0);
      assert.equal(string.text, value);
      assert.equal(string.startPosition.column, 5);
      assert.equal(string.endPosition.column, 5 + value.length);
      const scope = quote === "'" ? "string.single.sofistik" : "string.double.sofistik";
      assert.ok(scopeFor(value, value.length - 1).includes(scope));
      assert.ok(scopeFor("$(missing", 2).includes(scope));
      assert.ok(!scopeFor("$(missing", 2).includes("variable.other.sofistik"));
      assert.ok(!scopeFor("outside", 1).includes("string."));
      assert.ok(!scopeFor("outside", 1).includes("variable.other.sofistik"));
      assert.ok(scopeFor("7").includes("constant.numeric.sofistik"));
      assert.ok(scopeFor(";").includes("punctuation.terminator.record.sofistik"));
      assert.ok(!scopeFor(";").includes("string."));
    }
  });

  it("keeps doubled quote escapes and complete substitutions scoped within their string", async () => {
    await setUp("");
    for (const quote of ["'", '"']) {
      const substitution = `$(name${quote}${quote}tail)`;
      const value = `${quote}cost ${quote}${quote}quoted${quote}${quote} ${substitution}${quote}`;
      editor.setText(`+PROG AQUA\nHEAD ${value} outside\nEND\n`);
      await expectNoSyntaxError();
      assert.deepEqual(
        rootNode()
          .descendantsOfType("string")
          .map((node) => node.text),
        [value],
      );
      assert.deepEqual(
        rootNode()
          .descendantsOfType("dollar_variable")
          .map((node) => node.text),
        [substitution],
      );
      const scope = quote === "'" ? "string.single.sofistik" : "string.double.sofistik";
      assert.ok(scopeFor(value, value.length - 1).includes(scope));
      assert.ok(scopeFor("quoted", 1).includes(scope));
      assert.ok(scopeFor(substitution, 2).includes("variable.other.sofistik"));
      assert.ok(!scopeFor("outside", 1).includes("string."));
    }
  });

  it("updates quote recovery and following argument scopes after incremental delimiter edits", async () => {
    await setUp("");
    for (const quote of ["'", '"']) {
      editor.setText(`+PROG AQUA\nHEAD ${quote}cost $(NAME)${quote} outside 7 (1)\nEND\n`);
      await expectNoSyntaxError();
      const buffer = editor.getBuffer();
      const replace = async (index, length, text) => {
        buffer.setTextInRange(
          [
            buffer.positionForCharacterIndex(index),
            buffer.positionForCharacterIndex(index + length),
          ],
          text,
        );
        await expectNoSyntaxError();
      };
      await replace(editor.getText().indexOf(")"), 1, "");
      assert.deepEqual(rootNode().descendantsOfType("dollar_variable"), []);
      assert.deepEqual(rootNode().descendantsOfType("unterminated_string"), []);
      assert.ok(!scopeFor("$(NAME", 2).includes("variable.other.sofistik"));
      assert.ok(!scopeFor("outside", 1).includes("string."));

      let end = editor.getText().indexOf(`${quote} outside`);
      await replace(end, 1, "");
      assert.equal(rootNode().descendantsOfType("unterminated_string").length, 1);
      assert.ok(
        scopeFor("outside", 1).includes(
          quote === "'" ? "string.single.sofistik" : "string.double.sofistik",
        ),
      );
      await replace(end, 0, quote);
      assert.deepEqual(rootNode().descendantsOfType("unterminated_string"), []);
      assert.ok(!scopeFor("outside", 1).includes("string."));

      end = editor.getText().indexOf(`${quote} outside`);
      await replace(end, 0, `${quote}${quote}`);
      end = editor.getText().indexOf(`${quote} outside`);
      await replace(end, 0, ")");
      assert.deepEqual(
        rootNode()
          .descendantsOfType("dollar_variable")
          .map((node) => node.text),
        [`$(NAME${quote}${quote})`],
      );
      assert.ok(scopeFor("$(NAME", 2).includes("variable.other.sofistik"));
      assert.ok(!scopeFor("outside", 1).includes("string."));
      assert.ok(scopeFor("7").includes("constant.numeric.sofistik"));
      assert.deepEqual(
        rootNode()
          .descendantsOfType("parenthesized_expression")
          .map((node) => node.text),
        ["(1)"],
      );
    }
  });

  it("highlights variables and individual numbers in a sequence generator", async () => {
    await setUp("+PROG CSM\nGRP (24001 24000+#idt 1) ICS1 11 PHIF 0\nEND\n");

    await expectNoSyntaxError();
    assert.equal(rootNode().descendantsOfType("sequence_generator").length, 1);
    assert.ok(scopeFor("#idt", 1).includes("variable.other.sofistik"));
    for (const literal of ["(24001", "24000+#idt", "1)"]) {
      const scope = scopeFor(literal, literal.startsWith("(") ? 1 : 0);
      assert.ok(scope.includes("constant.numeric.sofistik"));
      assert.ok(!scope.includes("entity.name.function.sofistik"));
    }
    assert.ok(!scopeFor("+#idt").includes("constant.numeric.sofistik"));
  });

  it("separates numbers, units and operators throughout nested calculations and generators", async () => {
    const cases = [
      ["#x2/2+3.5E-3*4.[mm]-.25[m]", ["2", "3.5E-3", "4.", ".25"], ["[mm]", "[m]"], ["#x2"]],
      [
        "(MAX(#a(#i+2),.5[m])+7.[N/mm²]/8)",
        ["2", ".5", "7.", "8"],
        ["[m]", "[N/mm²]"],
        ["#a", "#i"],
      ],
      [
        "(-10[mm] 11+#id2*12[mm] 1.E-2[mm])",
        ["-10", "11", "12", "1.E-2"],
        ["[mm]", "[mm]", "[mm]"],
        ["#id2"],
      ],
      [
        "(#start+1[d] #end-2[d] 0.25[d])",
        ["1", "2", "0.25"],
        ["[d]", "[d]", "[d]"],
        ["#start", "#end"],
      ],
      ["#(SQR(#a(#i+2)*1.5E-3), 8.3)", [], [], ["#(SQR(#a(#i+2)*1.5E-3), 8.3)"]],
      ["#x*-2.5/3", ["-2.5", "3"], [], ["#x"]],
      ["(#a*-2.5+#b/-3.-4.)", ["-2.5", "-3.", "4."], [], ["#a", "#b"]],
      ["(1[kN/(m²*K)]+2[kN/(m²*K)])", ["1", "2"], ["[kN/(m²*K)]", "[kN/(m²*K)]"], []],
      [
        "(1[kN/(m²*K)] 2[kN/(m²*K)] .1[kN/(m²*K)])",
        ["1", "2", ".1"],
        ["[kN/(m²*K)]", "[kN/(m²*K)]", "[kN/(m²*K)]"],
        [],
      ],
    ];
    const prefix = "LET#v ";
    const rows = cases.map(([text]) => prefix + text);
    await setUp(["+PROG TEMPLATE", ...rows, "END", ""].join("\n"));
    await expectNoSyntaxError();

    for (const [index, [text, numbers, units, variables]] of cases.entries()) {
      // Compare whole colored spans to catch a sign, bracket or operator leaking into a value.
      const spans = (scope) => {
        const result = [];
        let current = "";
        for (let offset = 0; offset < text.length; offset++) {
          const scopes = editor
            .scopeDescriptorForBufferPosition([index + 1, prefix.length + offset])
            .getScopesArray();
          if (scopes.includes(scope)) current += text[offset];
          else if (current) {
            result.push(current);
            current = "";
          }
        }
        if (current) result.push(current);
        return result;
      };
      assert.deepEqual(spans("constant.numeric.sofistik"), numbers, text);
      assert.deepEqual(spans("constant.other.sofistik"), units, text);
      assert.deepEqual(spans("variable.other.sofistik"), variables, text);
    }
  });

  it("highlights only the called math function in calculations and indices", async () => {
    await setUp(
      "#define offset = ($(height)/TAN($(angle)))\n" +
        "+PROG TEMPLATE\n" +
        "LET#v SIN(30)+cos(45)*SQR(#v) MAX(1, miN(2,3)) SQRT(4) #idx(LOG10(100))\n" +
        "LET#w (TAN(#v)+ABS(-2)*LGT(8)) DIV(1,2) #SIN(3) MYSIN(1) sin_value(2) SIN\n" +
        'HEAD "SIN(1) #(SQR(4),8.1)" ! MAX(1,2)\nEND\n',
    );
    await expectNoSyntaxError();
    const calls = [];
    for (const [row, line] of editor.getText().split("\n").entries()) {
      let word = "";
      for (let column = 0; column <= line.length; column++) {
        if (
          column < line.length &&
          editor
            .scopeDescriptorForBufferPosition([row, column])
            .getScopesArray()
            .includes("support.function.math.sofistik")
        ) {
          word += line[column];
        } else if (word) {
          calls.push(word);
          word = "";
        }
      }
    }
    assert.deepEqual(calls, [
      "TAN",
      "SIN",
      "cos",
      "SQR",
      "MAX",
      "miN",
      "SQRT",
      "LOG10",
      "TAN",
      "ABS",
      "LGT",
      "DIV",
    ]);
  });

  it("highlights variables and quoted strings on the right side of a definition", async () => {
    await setUp("#DEFINE macro = poin qgrp 'PP' type pg p #Q_w x #x y #y ! note\n");

    assert.ok(scopeFor("#DEFINE", 1).includes("entity.name.section.sofistik"));
    assert.ok(scopeFor("macro", 1).includes("string.other.sofistik"));
    for (const value of ["#Q_w", "#x", "#y"]) {
      assert.ok(scopeFor(value, 1).includes("variable.other.sofistik"));
    }
    assert.ok(scopeFor("'PP'", 1).includes("string.single.sofistik"));
    for (const value of ["poin", "qgrp", "type", "pg"]) {
      const scope = scopeFor(value, 1);
      assert.ok(!scope.includes("entity.name.function.sofistik"));
      assert.ok(!scope.includes("string."));
      assert.ok(!scope.includes("variable.other.sofistik"));
      assert.ok(!scope.includes("constant.numeric.sofistik"));
      assert.ok(!scope.includes("constant.other.sofistik"));
    }
    assert.ok(scopeFor("! note", 1).includes("comment.line.sofistik"));
  });

  it("ends empty inline DEFINE values before following directives and records", async () => {
    const records = [
      "#define asetxt1 =",
      "#define asetxt2 = \t",
      "#include input.inc",
      "+PROG TEMPLATE",
      "#define empty_command =",
      "STO#saved 1",
      "END",
      "#define empty_eof =",
    ];
    for (const newline of ["\n", "\r\n"]) {
      for (const finalNewline of ["", newline]) {
        await setUp(records.join(newline) + finalNewline);
        await expectNoSyntaxError();
        const root = rootNode();
        const definitions = root.descendantsOfType("preprocessor_define_statement");
        assert.deepEqual(
          definitions.map((node) => node.childForFieldName("name").text),
          ["asetxt1", "asetxt2", "empty_command", "empty_eof"],
        );
        for (const definition of definitions) {
          const value = definition.childForFieldName("value");
          assert.equal(value.text.trim(), "=");
          assert.equal(value.startPosition.row, definition.startPosition.row);
          assert.equal(value.endPosition.row, definition.startPosition.row);
          assert.ok(
            scopeForNode(definition.childForFieldName("keyword"), 1).includes(
              "entity.name.section.sofistik",
            ),
          );
          assert.ok(
            scopeForNode(definition.childForFieldName("name"), 1).includes("string.other.sofistik"),
          );
        }
        assert.equal(root.descendantsOfType("program").length, 1);
        assert.ok(scopeFor("#include", 1).includes("entity.name.section.sofistik"));
        assert.ok(scopeFor("input.inc", 1).includes("string.other.sofistik"));
        assert.ok(scopeFor("+PROG", 1).includes("support.class.sofistik"));
        assert.ok(scopeFor("STO#saved", 1).includes("keyword.control.sofistik"));
        assert.ok(scopeFor("#saved", 1).includes("variable.other.sofistik"));
      }
    }
  });

  it("preserves following scopes when an inline DEFINE value is removed and restored", async () => {
    const prefix = "#define asetxt1 =";
    await setUp(`+PROG TEMPLATE\n${prefix} 'initial'\n#define asetxt2 =\nSTO#saved 1\nEND\n`);
    const buffer = editor.getBuffer();
    for (const value of ["", " \t", " 'restored'", ""]) {
      buffer.setTextInRange(
        [
          [1, prefix.length],
          [1, Infinity],
        ],
        value,
      );
      await expectNoSyntaxError();
      const definitions = rootNode().descendantsOfType("preprocessor_define_statement");
      assert.deepEqual(
        definitions.map((node) => node.childForFieldName("name").text),
        ["asetxt1", "asetxt2"],
      );
      assert.equal(definitions[0].childForFieldName("value").text.trim(), `=${value}`.trim());
      assert.equal(definitions[1].childForFieldName("value").text.trim(), "=");
      for (const definition of definitions) {
        assert.ok(
          scopeForNode(definition.childForFieldName("keyword"), 1).includes(
            "entity.name.section.sofistik",
          ),
        );
        assert.ok(
          scopeForNode(definition.childForFieldName("name"), 1).includes("string.other.sofistik"),
        );
      }
      assert.ok(scopeFor("STO#saved", 1).includes("keyword.control.sofistik"));
      assert.ok(scopeFor("#saved", 1).includes("variable.other.sofistik"));
      if (value.includes("restored")) {
        assert.ok(scopeFor("'restored'", 1).includes("string.single.sofistik"));
      }
    }
  });

  it("highlights dotted DEFINE names without extending STO or LET variables", async () => {
    await setUp(
      "#define ella-dyn-t.1-1=1.291354058607521\n" +
        "#define ella-linf-t.1\n" +
        "+PROG TEMPLATE\n" +
        "STO#plain.name 1\n" +
        "LET#other.name 2\n" +
        "END\n",
    );

    const root = rootNode();
    assert.equal(root.hasError, false);
    const defineNames = root.descendantsOfType("preprocessor_name");
    assert.deepEqual(
      defineNames.map((node) => node.text),
      ["ella-dyn-t.1-1", "ella-linf-t.1"],
    );
    for (const name of defineNames) {
      assert.ok(scopeForNode(name, name.text.indexOf(".") + 1).includes("string.other.sofistik"));
    }

    const variables = root.descendantsOfType("hash_variable");
    assert.deepEqual(
      variables.map((node) => node.text),
      ["#plain", "#other"],
    );
    for (const variable of variables) {
      assert.ok(scopeForNode(variable, 1).includes("variable.other.sofistik"));
    }
    for (const suffix of root
      .descendantsOfType("bare_value")
      .filter((node) => node.text === ".name")) {
      assert.ok(!scopeForNode(suffix, 1).includes("variable.other.sofistik"));
    }
  });

  it("does not highlight unknown TEMPLATE records as commands", async () => {
    await setUp("+PROG TEMPLATE\nGRP2 1\nasdasdasdas 2\nTEST OPT1 1\nEND\n");

    const root = rootNode();
    assert.equal(root.hasError, false);
    assert.deepEqual(
      root.descendantsOfType("invalid_command").map((node) => node.text),
      ["GRP2", "asdasdasdas"],
    );
    assert.deepEqual(
      root.descendantsOfType("command_name").map((node) => node.text),
      ["TEST"],
    );
    assert.ok(!scopeFor("GRP2", 1).includes("keyword.control.sofistik"));
    assert.ok(!scopeFor("asdasdasdas", 1).includes("keyword.control.sofistik"));
    assert.ok(scopeFor("TEST", 1).includes("keyword.control.sofistik"));
  });

  it("highlights a dollar variable on the right side of a definition", async () => {
    await setUp("#DEFINE project = $(probase)\n");

    assert.ok(scopeFor("project", 1).includes("string.other.sofistik"));
    assert.ok(scopeFor("$(probase)", 2).includes("variable.other.sofistik"));
    assert.ok(!scopeFor(" = ", 1).includes("keyword.operator.sofistik"));
  });

  it("highlights the closing parenthesis of a nested DEFINE substitution", async () => {
    const variable = "$(k_A_$(crck))";
    const line = `#define asetxt1 = grp2 'PP' quex ${variable}`;
    await setUp(line.slice(0, -1));
    editor.getBuffer().insert([0, line.length - 1], ")");
    await expectNoSyntaxError();

    assert.ok(scopeFor(variable, variable.length - 1).includes("variable.other.sofistik"));
    assert.deepEqual(
      rootNode()
        .descendantsOfType("dollar_variable")
        .map((node) => node.text),
      [variable],
    );
  });

  it("highlights variables in DEFINE bodies before the first program", async () => {
    await setUp(
      "#define ella-lanes\n" +
        "lane t.1 $(lanes-props)\n" +
        "lane t.2 $(lanes-props)\n" +
        "lane t.3 $(lanes-props)\n" +
        "lane t.4 $(lanes-props)\n" +
        "#enddef\n",
    );

    const root = rootNode();
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("unscoped_record").length, 4);
    const variables = root.descendantsOfType("dollar_variable");
    assert.deepEqual(
      variables.map((node) => node.text),
      Array(4).fill("$(lanes-props)"),
    );
    for (const variable of variables) {
      assert.ok(scopeForNode(variable, 2).includes("variable.other.sofistik"));
    }
  });

  it("highlights preprocessor directive arguments by value type", async () => {
    await setUp(
      '#INCLUDE maxima-supp\n#INCLUDE "$(project).dat"\n#INCLUDE $(include_path)\n#INCLUDE #i_results\n',
    );

    assert.ok(scopeFor("maxima-supp", 1).includes("string.other.sofistik"));
    assert.ok(scopeFor('"$(project).dat"', 1).includes("string.other.sofistik"));
    assert.ok(scopeFor("$(include_path)", 2).includes("variable.other.sofistik"));
    assert.ok(scopeFor("#i_results", 1).includes("variable.other.sofistik"));
  });

  it("preserves a trailing comment after a flat definition value", async () => {
    await setUp("#DEFINE no = 119 ! only vertical live\n");

    await expectNoSyntaxError();
    assert.ok(scopeFor("no", 1).includes("string.other.sofistik"));
    assert.ok(!scopeFor("119", 1).includes("constant.numeric.sofistik"));
    assert.ok(!scopeFor("119", 1).includes("entity.name.function.sofistik"));
    assert.ok(scopeFor("! only vertical live", 1).includes("comment.line.sofistik"));
  });

  it("keeps preprocessor conditionals flat and their bodies in module scope", async () => {
    await setUp(FLAT_PREPROCESSOR_FIXTURE);

    await expectNoSyntaxError();
    assert.deepEqual(
      rootNode()
        .descendantsOfType("preprocessor_keyword")
        .map((node) => node.text.toUpperCase()),
      ["#IF", "#ELSEIF", "#ELSE", "#ENDIF"],
    );

    for (const keyword of ["#IF", "#ELSEIF", "#ELSE", "#ENDIF"]) {
      assert.ok(scopeFor(keyword, 1).includes("entity.name.section.sofistik"));
    }

    for (const condition of ["#first_condition", "$(alternate)"]) {
      const scope = scopeFor(condition, 1);
      assert.ok(scope.includes("variable.other.sofistik"));
      assert.ok(!scope.includes("entity.name.function.sofistik"));
      assert.ok(!scope.includes("string.other.sofistik"));
    }

    for (const command of ["NODE 1", "NODE 2", "NODE 3"]) {
      assert.ok(scopeFor(command, 1).includes("keyword.control.sofistik"));
    }
    for (const item of ["X #first_x", "X #alternate_x", "X #fallback_x"]) {
      assert.ok(scopeFor(item).includes("entity.name.function.sofistik"));
    }
    for (const variable of ["#first_x", "#alternate_x", "#fallback_x"]) {
      assert.ok(scopeFor(variable, 1).includes("variable.other.sofistik"));
    }
  });

  it("parses representative files without changing scope around preprocessor definitions", async () => {
    await setUp(REGRESSION_FIXTURE);

    const root = rootNode();
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("program").length, 3);
    assert.equal(root.descendantsOfType("commented_program_header").length, 2);
    assert.ok(!root.toString().includes("preprocessor_define_block"));
    assert.equal(
      root.descendantsOfType("ignored_text").some((node) => node.text.includes("11 Belki")),
      true,
    );
    assert.deepEqual(
      root.descendantsOfType("sequence_generator").map((node) => node.text),
      ["(80 89 1)"],
    );
    assert.ok(
      root
        .descendantsOfType("hash_variable")
        .map((node) => node.text)
        .includes("#q_bk"),
    );
    assert.ok(
      root
        .descendantsOfType("unit")
        .map((node) => node.text)
        .includes("[N/m]"),
    );

    const commandNames = root
      .descendantsOfType("command_name")
      .map((node) => node.text.toUpperCase());
    assert.ok(commandNames.includes("HEAD"));
    assert.ok(commandNames.includes("SUPP"));
  });

  it("applies stable scopes to the representative regression cases", async () => {
    await setUp(REGRESSION_FIXTURE);

    assert.ok(scopeFor("$prog sofiload", 1).includes("support.class.sofistik"));
    assert.ok(scopeFor("$prog maxima", 7).includes("support.class.sofistik"));
    assert.ok(scopeFor("head variables", 1).includes("keyword.control.sofistik"));
    assert.ok(scopeFor("end\n\n+prog sofiload", 1).includes("keyword.control.sofistik"));
    assert.ok(scopeFor("#q_bk", 1).includes("variable.other.sofistik"));
    assert.ok(scopeFor("[N/m]", 1).includes("constant.other.sofistik"));
    assert.ok(scopeFor("(80 89 1)", 1).includes("constant.numeric.sofistik"));
    assert.ok(!scopeFor("(80 89 1)", 1).includes("entity.name.function.sofistik"));
    assert.ok(scopeFor("lc #lc0", 1).includes("keyword.control.sofistik"));
    assert.ok(scopeFor("copy #lc0", 1).includes("keyword.control.sofistik"));
    assert.ok(scopeFor("supp $(no)", 1).includes("keyword.control.sofistik"));
    assert.ok(scopeFor("maxima-supp", 1).includes("string.other.sofistik"));
    assert.ok(scopeFor("#enddef", 1).includes("entity.name.section.sofistik"));
    assert.ok(!scopeFor("11 Belki", 1).includes("invalid.illegal.sofistik"));
  });

  it("highlights every variable occurrence inside a parenthesized expression", async () => {
    await setUp(REGRESSION_FIXTURE);

    const expression = "(#L_1)+(#L_2-#L_1+#L_0)*(#i/(#L_n-1))";
    const expressionStart = editor.getText().indexOf(expression);
    assert.notEqual(expressionStart, -1);
    const matches = [...expression.matchAll(/#[A-Za-z][A-Za-z0-9_]*/g)];
    assert.deepEqual(
      matches.map((match) => match[0]),
      ["#L_1", "#L_2", "#L_1", "#L_0", "#i", "#L_n"],
    );

    for (const match of matches) {
      const position = editor
        .getBuffer()
        .positionForCharacterIndex(expressionStart + match.index + 1);
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition(position)
          .toString()
          .includes("variable.other.sofistik"),
      );
    }

    assert.ok(scopeFor("#L_n-1", 5).includes("constant.numeric.sofistik"));
    for (const literal of ["(", ")", "+", "-", "*", "/", "1"]) {
      const position = editor
        .getBuffer()
        .positionForCharacterIndex(expressionStart + expression.indexOf(literal));
      const scope = editor.scopeDescriptorForBufferPosition(position).toString();
      assert.ok(!scope.includes("constant.numeric.sofistik"));
      assert.ok(!scope.includes("entity.name.function.sofistik"));
    }
  });

  it("highlights both variable syntaxes and quoted strings in a LET definition", async () => {
    await setUp(
      "+PROG SOFILOAD\n" +
        "LET#D_1 1.2+0.40+#D_F ; " +
        "LET#POS #L_1+#D_1+(#L_2-#L_1-#D_1)*(#I/(#L_N-1))+$(OFFSET) \"double\" 'single'\n" +
        "END\n",
    );

    await expectNoSyntaxError();
    const statement = rootNode().descendantsOfType("variable_statement")[1];
    const variables = [
      ...statement.descendantsOfType("hash_variable"),
      ...statement.descendantsOfType("dollar_variable"),
    ];
    assert.deepEqual(
      variables.map((node) => node.text),
      ["#POS", "#L_1", "#D_1", "#L_2", "#L_1", "#D_1", "#I", "#L_N", "$(OFFSET)"],
    );
    for (const variable of variables) {
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition(variable.startPosition)
          .toString()
          .includes("variable.other.sofistik"),
      );
    }

    const strings = statement.descendantsOfType("string");
    assert.deepEqual(
      strings.map((node) => node.text),
      ['"double"', "'single'"],
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition(strings[0].startPosition)
        .toString()
        .includes("string.double.sofistik"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition(strings[1].startPosition)
        .toString()
        .includes("string.single.sofistik"),
    );

    const expression = "#L_1+#D_1+(#L_2-#L_1-#D_1)*(#I/(#L_N-1))";
    const expressionStart = editor.getText().indexOf(expression);
    for (const token of ["+", "-", "*", "/", "(", ")"]) {
      const position = editor
        .getBuffer()
        .positionForCharacterIndex(expressionStart + expression.indexOf(token));
      const scope = editor.scopeDescriptorForBufferPosition(position).toString();
      assert.ok(!scope.includes("variable.other.sofistik"));
      assert.ok(!scope.includes("string."));
      assert.ok(!scope.includes("keyword.operator.sofistik"));
      assert.ok(!scope.includes("entity.name.function.sofistik"));
    }
  });

  it("highlights variables and quoted strings inside TEXT blocks", async () => {
    await setUp(
      "+PROG AQUA\n" +
        "<TEXT,FILE=+#outfile,PATH=$(folder),TITLE='PP'>\n" +
        "plain #title $(project) \"double\" 'single'\n" +
        "<\\TEXT>\nEND\n",
    );

    await expectNoSyntaxError();
    for (const variable of ["#outfile", "$(folder)", "#title", "$(project)"]) {
      assert.ok(scopeFor(variable, 1).includes("variable.other.sofistik"));
    }
    assert.ok(scopeFor("'PP'", 1).includes("string.single.sofistik"));
    assert.ok(scopeFor('"double"', 1).includes("string.double.sofistik"));
    assert.ok(scopeFor("'single'", 1).includes("string.single.sofistik"));
    assert.ok(scopeFor("plain", 1).includes("string.unquoted.sofistik"));
    assert.ok(scopeFor("<TEXT", 1).includes("support.function.sofistik"));
    assert.ok(scopeFor(">\nplain", 0).includes("support.function.sofistik"));
    assert.ok(scopeFor("<\\TEXT>", 1).includes("support.function.sofistik"));
  });

  it("highlights variables but not operators in a flat preprocessor condition", async () => {
    await setUp("#IF $(project)<>$(probase)\n#ENDIF\n");

    for (const variable of ["$(project)", "$(probase)"]) {
      assert.ok(scopeFor(variable, 2).includes("variable.other.sofistik"));
    }
    const operatorScope = scopeFor("<>", 0);
    assert.ok(!operatorScope.includes("keyword.operator.sofistik"));
    assert.ok(!operatorScope.includes("constant.numeric.sofistik"));
    assert.ok(!operatorScope.includes("entity.name.function.sofistik"));
  });

  it("keeps every command in an AQB definition after END in module scope", async () => {
    await setUp("+PROG AQB\nEND\n#DEFINE aqblcs\nLC 1\nLC 2\nLC 3\n#ENDDEF\n");

    await expectNoSyntaxError();
    const commands = rootNode().descendantsOfType("command_name");
    assert.deepEqual(
      commands.map((node) => node.text.toUpperCase()),
      ["LC", "LC", "LC"],
    );
    for (const command of commands) {
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition(command.startPosition)
          .toString()
          .includes("keyword.control.sofistik"),
      );
    }
  });

  it("highlights named quoted and unterminated string variants", async () => {
    await setUp(MODERN_SYNTAX_FIXTURE);

    const root = rootNode();
    const expected = [
      ["single_doubled_quoted_string", "''single doubled''", "string.single.sofistik"],
      ["double_doubled_quoted_string", '""double doubled""', "string.double.sofistik"],
      ["single_quoted_string", "'single $(one)'", "string.single.sofistik"],
      ["double_quoted_string", '"double $(two)"', "string.double.sofistik"],
      ["unterminated_single_quoted_string", "'unterminated", "string.single.sofistik"],
      ["unterminated_double_quoted_string", '"unterminated', "string.double.sofistik"],
    ];

    for (const [type, text, expectedScope] of expected) {
      const node = root.descendantsOfType(type).find((candidate) => candidate.text === text);
      assert.notEqual(node, undefined);
      for (const offset of [0, 1, text.length - 1]) {
        const scope = scopeForNode(node, offset);
        assert.ok(scope.includes(expectedScope));
        assert.ok(!scope.includes("invalid.illegal.sofistik"));
      }
    }

    for (const variable of ["$(one)", "$(two)"]) {
      assert.ok(scopeFor(variable, 2).includes("variable.other.sofistik"));
    }
    for (const bareValue of ["BAUMANN'S", "f'=", "tent'"]) {
      assert.ok(!scopeFor(bareValue, 1).includes("string."));
    }
  });

  it("highlights CDB, references, numbers, and recursive hash names by node type", async () => {
    await setUp(MODERN_SYNTAX_FIXTURE);

    const root = rootNode();
    const cdbStatements = root.descendantsOfType("cdb_statement");
    assert.deepEqual(
      cdbStatements.map((statement) => statement.childForFieldName("keyword").text),
      ["@KEY", "@CDB"],
    );
    for (const statement of cdbStatements) {
      assert.ok(
        scopeForNode(statement.childForFieldName("keyword"), 1).includes(
          "keyword.control.sofistik",
        ),
      );
    }

    const references = root.descendantsOfType("at_reference");
    assert.deepEqual(
      references.map((node) => node.text),
      ["@name", "@1", "@-2", "@(#A+1)"],
    );
    for (const reference of references) {
      assert.ok(scopeForNode(reference, 1).includes("variable.other.sofistik"));
    }

    const invalidReference = root.descendantsOfType("invalid_at_reference")[0];
    assert.equal(invalidReference.text, "@???");
    assert.ok(!scopeForNode(invalidReference, 1).includes("invalid.illegal.sofistik"));
    assert.ok(!scopeForNode(invalidReference, 1).includes("variable.other.sofistik"));

    const numericValues = [
      ...root.descendantsOfType("number"),
      ...root.descendantsOfType("number_list"),
    ];
    assert.ok(numericValues.map((node) => node.text).includes("1,2,3"));
    for (const value of numericValues) {
      assert.ok(scopeForNode(value).includes("constant.numeric.sofistik"));
    }
    assert.deepEqual(
      root.descendantsOfType("punctuated_value").map((node) => node.text),
      [":AXIS", "~OR", "\\REF"],
    );

    const outerVariable = root
      .descendantsOfType("hash_variable")
      .find((node) => node.text === "#BN(#BN(0))");
    assert.notEqual(outerVariable, undefined);
    assert.equal(outerVariable.childForFieldName("arguments").type, "hash_arguments");
    assert.deepEqual(
      outerVariable
        .childForFieldName("arguments")
        .descendantsOfType("hash_variable")
        .map((node) => node.text),
      ["#BN(0)"],
    );

    for (const name of root.descendantsOfType("hash_variable_name")) {
      assert.ok(scopeForNode(name, 1).includes("variable.other.sofistik"));
    }

    const formatted = root.descendantsOfType("formatted_value")[0];
    assert.equal(formatted.text, "#(#Nold,8.1)");
    assert.equal(formatted.childForFieldName("value").type, "parenthesized_expression");
    assert.ok(scopeForNode(formatted).includes("variable.other.sofistik"));

    const literalHash = root.descendantsOfType("literal_hash")[0];
    assert.equal(literalHash.text, "#");
    assert.ok(!scopeForNode(literalHash).includes("variable.other.sofistik"));
    assert.ok(!scopeForNode(literalHash).includes("invalid.illegal.sofistik"));
  });

  it("marks unknown TEMPLATE commands invalid while keeping tolerated syntax in named nodes", async () => {
    await setUp(MODERN_SYNTAX_FIXTURE);

    const root = rootNode();
    assert.equal(root.hasError, false);
    assert.ok(!root.toString().includes("(ERROR"));
    assert.ok(!root.toString().includes("(MISSING"));
    assert.deepEqual(
      root.descendantsOfType("invalid_command").map((node) => node.text),
      ["WHATEVER", "CUSTOM"],
    );
    assert.deepEqual(
      root.descendantsOfType("variable_keyword").map((node) => node.text),
      ["LET"],
    );
    assert.ok(
      root
        .descendantsOfType("command_name")
        .map((node) => node.text)
        .includes("KOPF"),
    );

    const orphanTypes = [
      "orphan_elseif_record",
      "orphan_else_record",
      "orphan_endif_record",
      "orphan_endloop_record",
      "orphan_text_end",
      "orphan_picture_end",
    ];
    for (const type of orphanTypes) {
      const orphan = root.descendantsOfType(type)[0];
      assert.notEqual(orphan, undefined);
      assert.ok(!scopeForNode(orphan, 1).includes("invalid.illegal.sofistik"));
    }

    for (const type of [
      "orphan_elseif_record",
      "orphan_else_record",
      "orphan_endif_record",
      "orphan_endloop_record",
    ]) {
      const keyword = root.descendantsOfType(type)[0].childForFieldName("keyword");
      assert.ok(scopeForNode(keyword, 1).includes("keyword.control.sofistik"));
    }
    for (const type of ["orphan_text_end", "orphan_picture_end"]) {
      const delimiter = root.descendantsOfType(type)[0].childForFieldName("delimiter");
      assert.ok(scopeForNode(delimiter, 1).includes("support.function.sofistik"));
    }

    assert.equal(root.descendantsOfType("apply_statement").length, 0);
  });

  it("keeps highlighting and folds scoped when END is missing", async () => {
    await setUp("+PROG AQUA\nHEAD first\n+PROG ASE\nHEAD second\nEND\n");

    const root = rootNode();
    const programs = root.descendantsOfType("program");
    assert.equal(root.hasError, false);
    assert.ok(!root.toString().includes("(ERROR"));
    assert.ok(!root.toString().includes("(MISSING"));
    assert.equal(programs.length, 2);
    assert.equal(programs[0].descendantsOfType("unterminated_input_block").length, 1);

    for (const program of programs) {
      const module = program.descendantsOfType("module_name")[0];
      const command = program.descendantsOfType("command_name")[0];
      assert.ok(scopeForNode(module, 1).includes("support.class.sofistik"));
      assert.ok(scopeForNode(command, 1).includes("keyword.control.sofistik"));
    }

    assert.equal(editor.isFoldableAtBufferRow(0), true);
    expectFoldAt(0, [0, 1]);
  });

  it("keeps control highlighting after repeated END records", async () => {
    await setUp(
      "+PROG ASE\nHEAD example\nEND\nLOOP#i ASE_ITER ; STO#iter50(#i) #ASE_ITER(#i) ; ENDLOOP\nEND\nLC 5002\nEND\n",
    );

    const root = rootNode();
    const program = root.descendantsOfType("program")[0];
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("program").length, 1);
    assert.equal(program.descendantsOfType("end_record").length, 3);
    assert.equal(program.descendantsOfType("loop_block").length, 1);
    for (const text of ["LOOP#i", "ENDLOOP", "STO#iter50", "LC 5002"]) {
      assert.ok(scopeFor(text, 1).includes("keyword.control.sofistik"));
    }
    for (const variable of ["#i", "#iter50", "#ASE_ITER"]) {
      assert.ok(scopeFor(variable, 1).includes("variable.other.sofistik"));
    }
  });

  it("keeps command words inside legacy multiline text unscoped", async () => {
    await setUp(
      '+PROG SOFIMSHA\nTXBB Analysis\nMASS #A "$(B)" remains prose\nTXEN\nPAGE UNII 0\nEND\n',
    );

    const root = rootNode();
    assert.equal(root.hasError, false);
    assert.deepEqual(
      root.descendantsOfType("command_name").map((node) => node.text),
      ["TXBB", "TXEN", "PAGE"],
    );
    assert.ok(!scopeFor("MASS", 1).includes("keyword.control.sofistik"));
    assert.ok(scopeFor("#A", 1).includes("variable.other.sofistik"));
    assert.ok(scopeFor("$(B)", 2).includes("variable.other.sofistik"));
    assert.ok(scopeFor('"$(B)"', 0).includes("string.double.sofistik"));
  });

  it("parses, highlights, and folds PICT blocks in a program body and tail", async () => {
    await setUp(MODERN_SYNTAX_FIXTURE);

    const root = rootNode();
    const program = root.descendantsOfType("program")[0];
    const pictures = root.descendantsOfType("picture_block");
    assert.equal(pictures.length, 2);
    assert.equal(pictures[0].parent.type, "program_body_group");
    assert.equal(pictures[0].parent.parent.type, "input_block");
    assert.equal(
      program
        .childrenForFieldName("tail")
        .some(
          (node) => node.type === "picture_block" && node.startIndex === pictures[1].startIndex,
        ),
      true,
    );
    assert.deepEqual(
      pictures.map((picture) => picture.descendantsOfType("command_name").map((node) => node.text)),
      [["KOPF"], ["HEAD"]],
    );

    for (const picture of pictures) {
      for (const delimiter of picture.descendantsOfType("picture_delimiter")) {
        const scope = scopeForNode(delimiter, 1);
        assert.ok(scope.includes("support.function.sofistik"));
        assert.ok(!scope.includes("invalid.illegal.sofistik"));
      }
      assert.equal(editor.isFoldableAtBufferRow(picture.startPosition.row), true);
    }
  });

  it("exposes nested program and command symbols", async () => {
    await setUp("+PROG AQUA\nCONC 1 C 30\nEND\n");
    const groups = await editor.getGrammarQueryCaptureGroups("tagsQuery");
    const captures = groups.find(({ grammar }) => grammar === editor.getGrammar()).captures;

    assert.deepEqual(
      captures
        .filter((capture) => capture.name.startsWith("definition."))
        .map((capture) => [capture.name, capture.node.type]),
      [
        ["definition.module", "program"],
        ["definition.method", "command"],
      ],
    );
    assert.deepEqual(
      captures.filter((capture) => capture.name === "name").map((capture) => capture.node.text),
      ["AQUA", "CONC"],
    );
  });

  it("preserves ordered symbol captures and definition ranges across syntax fixtures", async () => {
    for (const text of [REGRESSION_FIXTURE, FLAT_PREPROCESSOR_FIXTURE, MODERN_SYNTAX_FIXTURE]) {
      await setUp(text);
      const root = rootNode();
      const expected = [];
      for (const program of root.descendantsOfType("program")) {
        const module = program.childForFieldName("header")?.childForFieldName("module");
        if (module?.type !== "module_name") continue;
        expected.push({ name: "definition.module", node: program }, { name: "name", node: module });
      }
      for (const command of root.descendantsOfType("command")) {
        const name = command.childForFieldName("name");
        if (name?.type !== "command_name") continue;
        expected.push({ name: "definition.method", node: command }, { name: "name", node: name });
      }
      expected.sort(
        (first, second) =>
          first.node.startIndex - second.node.startIndex ||
          second.node.endIndex - first.node.endIndex,
      );
      const groups = await editor.getGrammarQueryCaptureGroups("tagsQuery");
      const captures = groups.find(({ grammar }) => grammar === editor.getGrammar()).captures;
      const describe = ({ name, node }) => [name, node.type, node.startIndex, node.endIndex];
      assert.deepEqual(captures.map(describe), expected.map(describe));
    }
  });

  it("retains all command symbols and the complete program range after editing a large tail", async () => {
    const commandCount = 2048;
    const text = "+PROG AQUA\n" + "CONC NO 1\n".repeat(commandCount) + "END\n";
    await setUp(text);
    const buffer = editor.getBuffer();
    buffer.append("x");
    await expectNoSyntaxError();

    const groups = await editor.getGrammarQueryCaptureGroups("tagsQuery");
    const captures = groups.find(({ grammar }) => grammar === editor.getGrammar()).captures;
    const programs = captures.filter((capture) => capture.name === "definition.module");
    const commands = captures.filter((capture) => capture.name === "definition.method");
    assert.equal(programs.length, 1);
    assert.equal(programs[0].node.text, text + "x");
    assert.equal(commands.length, commandCount);
    assert.equal(commands[0].node.startPosition.row, 1);
    assert.equal(commands.at(-1).node.startPosition.row, commandCount);
    assert.equal(captures.filter((capture) => capture.name === "name").length, commandCount + 1);

    buffer.delete([
      [commandCount + 2, 0],
      [commandCount + 2, 1],
    ]);
    await expectNoSyntaxError();
    const restored = await editor.getGrammarQueryCaptureGroups("tagsQuery");
    const restoredCaptures = restored.find(
      ({ grammar }) => grammar === editor.getGrammar(),
    ).captures;
    assert.equal(
      restoredCaptures.find((capture) => capture.name === "definition.module").node.text,
      text,
    );
    assert.equal(
      restoredCaptures.filter((capture) => capture.name === "definition.method").length,
      commandCount,
    );
  });

  it("folds complete real and commented program scopes plus flat definitions", async () => {
    await setUp(
      "+PROG AQB\n" +
        "HEAD ULS/E+P\n" +
        "END\n" +
        "#DEFINE aqblcs\n" +
        "LC 1\n" +
        "LC 2\n" +
        "#ENDDEF\n" +
        "+PROG TEMPLATE\n" +
        "HEAD variables\n" +
        "END\n" +
        "$PROG ASE\n" +
        "#DEFINE ASE_CTRL\n" +
        "PAGE UNII 0\n" +
        "#ENDDEF\n" +
        "$PROG AQB\n" +
        "#DEFINE AQB_CTRL\n" +
        "PAGE UNII 0\n" +
        "PAGE UNII 1\n" +
        "#ENDDEF\n",
    );

    expectFoldableRows([0, 3, 7, 10, 11, 14, 15], [1, 2, 4, 5, 8, 9, 12, 13, 16, 17, 18]);
    expectFoldAt(0, [0, 6]);
    expectFoldAt(3, [3, 5]);
    expectFoldAt(10, [10, 13]);
    expectFoldAt(14, [14, 18]);
  });

  it("folds nested and flat preprocessor conditions only from their IF headers", async () => {
    await setUp(
      "+PROG SOFIMSHA\n" +
        "#IF #outer\n" +
        "NODE 1 X 0\n" +
        "#IF #inner\n" +
        "NODE 2 X 1\n" +
        "#ELSEIF #alternate\n" +
        "NODE 3 X 2\n" +
        "#ELSE\n" +
        "NODE 4 X 3\n" +
        "#ENDIF\n" +
        "#ENDIF\n" +
        "#IF #flat\n" +
        "NODE 5 X 4\n" +
        "#ENDIF\n" +
        "END\n",
    );

    expectFoldableRows([0, 1, 3, 11], [2, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14]);
    expectFoldAt(1, [1, 9]);
    expectFoldAt(3, [3, 8]);
    expectFoldAt(11, [11, 12]);
  });

  it("folds balanced nested loops only from their LOOP headers", async () => {
    await setUp(
      "+PROG SOFIMSHA\n" +
        "LOOP 2\n" +
        "LOOP 3\n" +
        "NODE 1 X 0\n" +
        "ENDLOOP\n" +
        "ENDLOOP\n" +
        "END\n",
    );

    expectFoldableRows([0, 1, 2], [3, 4, 5, 6]);
    expectFoldAt(1, [1, 4]);
    expectFoldAt(2, [2, 3]);
  });
});
