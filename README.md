# language-sofistik

Syntax highlighting for SOFiSTiK structural analysis software.

Provides Tree-sitter grammars for SOFiSTiK CADINP files and `sofistik.def` configuration files. The central `language-log` package supplies the output grammar.

Variable statements such as `STO#value 1` and `LET #value 2` end the active table and retain their keyword highlighting. A new explicit header starts another table. `#INCLUDE` and `#UNDEF` directives can appear between table rows. Legacy `$BLOCK BEG1`, `$BLOCK END1` and `$BLOCK SET1` directives use preprocessor highlighting.

`SYS` command text and `APPLY` filenames use string highlighting, with `$(...)` macros highlighted inside them. The whole `SYS` command line is literal text, including shell punctuation and dollar signs; `APPLY` still permits a trailing CADINP comment.

> **NOTE**: This package is not an official SOFiSTiK product and is not affiliated with or endorsed by SOFiSTiK AG.

## Features

- **Grammars**: provides Tree-sitter grammars for SOFiSTiK input files.
- **Syntax highlighting**: supports `.dat`, `.gra`, `.grb`, `.results` and `.include` input files.
- **DEF configuration**: highlights keys, values, sections and description lines in `sofistik.def` files.
- **Include context**: selects the SOFiPLUS module vocabulary from the include filename without requiring a PROG header.
- **Structure**: provides folding and outline symbols for programs, commands and control blocks.
- **Output file support**: the central `language-log` package provides the grammar for `.erg`, `.lst`, `.prt` and `.urs` files.
- **Language coverage**: recognizes English and German CADINP vocabulary through SOFiSTiK 2027, including the SLAB module and the COMPOSITE commands added in 2026.
- **Snippets**: `prog` snippet scaffolds a PROG block with HEAD and END.

![SOFiSTiK syntax highlighting at the default editor font size.](.github/demo.png)

## Installation

To install `language-sofistik` search for it in the Install pane of the Lumine settings, or run the command `lumine --install lumine-code/language-sofistik`.

## Include files

The [SOFiPLUS include filenames](https://docs.sofistik.com/2025/en/sofiplus/working_with_include_files/working_with_include_files.html) select the initial module for command and parameter highlighting:

| Filename                     | Module    |
| ---------------------------- | --------- |
| `aqa.include`                | AQUA      |
| `msh.include`                | SOFiMSHC  |
| `lfd.include`                | SOFiLOAD  |
| `dsn.include`                | DECREATOR |
| `spt.include`, `tnd.include` | TENDON    |

Names are matched without regard to case. The file remains a fragment: no PROG header or END record is added. An explicit `+PROG` or `$PROG` header selects its own module. Other `.include` files use the ordinary CADINP grammar and can declare their context with `$PROG`. SOFiPLUS expects include input in English.

## DEF configuration

The `sofistik.def` grammar follows the SOFiSTiK definition reader described in the [DEF and environment variable documentation](https://docs.sofistik.com/2026/en/fea/basic/def_env_variable.html): the first `=` separates a key from its literal value. Prefer `KEY=value`: spaces before `=` belong to the key, and spaces after it belong to the value. Values preserve paths, commas, semicolons, dollar signs, hash characters and additional equals signs.

Lines without `=` are ignored descriptions, conventionally prefixed with `#`. A hash-prefixed line containing `=` is still an assignment with a literal hash in its key. `[section]` headers support folding and outline symbols. Filename matching is case-insensitive; other `.def` files are not assigned this grammar automatically.

## Contributing

Got ideas to make this package better, found a bug, or want to help add new features? Just drop your thoughts on GitHub. Any feedback is welcome!
