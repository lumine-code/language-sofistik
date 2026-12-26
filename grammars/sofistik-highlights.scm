; PROGRAMS AND RECORDS
; ====================

(program_sigil) @support.class.sofistik
(commented_program_sigil) @support.class.sofistik
[(sys_sigil)
 (apply_sigil)] @support.class.sofistik
(module_name) @support.class.sofistik
(program_option) @comment.other.sofistik
(command_name) @keyword.control.sofistik
(item_name) @entity.name.function.sofistik
";" @punctuation.terminator.record.sofistik

; CADINP CONTROL AND PREPROCESSING
; ================================

(control_keyword) @keyword.control.sofistik
(variable_keyword) @keyword.control.sofistik
(cdb_keyword) @keyword.control.sofistik
(preprocessor_keyword) @entity.name.section.sofistik

; Recovery nodes can contain arbitrary words parsed as preprocessor names.
; Only names belonging to actual directives should receive a string scope.
(preprocessor_define_header
  name: (preprocessor_name) @string.other.sofistik)
(preprocessor_define_statement
  name: (preprocessor_name) @string.other.sofistik)

; VALUES
; ======

(sys_statement
  argument: (_) @string.unquoted.sofistik)
(apply_statement
  argument: (_) @string.unquoted.sofistik)

(number) @constant.numeric.sofistik
(number_list) @constant.numeric.sofistik
(unit) @constant.other.sofistik

; The lexer can classify the sign in an exponent as an arithmetic operator.
((operator_expression) @constant.numeric.sofistik
  (#match? @constant.numeric.sofistik "^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)[Ee][+-]\\d+$"))

; A signed value immediately before a comma and whitespace can be a bare token.
((bare_value) @constant.numeric.sofistik
  (#match? @constant.numeric.sofistik "^(?:[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[Ee][+-]?\\d+)?,)+$")
  (#set! adjust.offsetEnd -1))

; A single parenthesized quantity stays in one content node. Keep the
; parentheses, format specifications and compound expressions unstyled.
((parenthesized_expression . (parenthesized_content) @constant.numeric.sofistik .)
  (#is-not? test.descendantOfType formatted_value)
  (#match? @constant.numeric.sofistik "^\\s*[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[Ee][+-]?\\d+)?(?:\\[[^\\]]+\\])?\\s*$")
  (#set! adjust.startAndEndAroundFirstMatchOf "[^\\s\\[]+"))

((parenthesized_expression . (parenthesized_content) @constant.other.sofistik .)
  (#is-not? test.descendantOfType formatted_value)
  (#match? @constant.other.sofistik "^\\s*[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[Ee][+-]?\\d+)?\\[[^\\]]+\\]\\s*$")
  (#set! adjust.startAndEndAroundFirstMatchOf "\\[[^\\]]+\\]"))

[(single_quoted_string)
 (single_doubled_quoted_string)
 (unterminated_single_quoted_string)] @string.single.sofistik

[(double_quoted_string)
 (double_doubled_quoted_string)
 (unterminated_double_quoted_string)] @string.double.sofistik

(preprocessor_directive
  argument: (_) @string.other.sofistik)

[(dollar_variable)
 (formatted_value)] @variable.other.sofistik
(hash_variable
  name: (hash_variable_name) @variable.other.sofistik)
(at_reference) @variable.other.sofistik

; TEXT AND METADATA
; =================

[(text_delimiter)
 (text_end)
 (picture_delimiter)] @support.function.sofistik
(text_content) @string.unquoted.sofistik
(text_fragment) @string.unquoted.sofistik
(metadata) @meta.sofistik

((metadata) @meta.version.sofistik
  (#match? @meta.version.sofistik "^@\\s*[Ss][Oo][Ff][Ii][Ss][Tt][Ii][Kk]\\s+[0-9]{4}"))

; COMMENTS
; ========

[(comment)
 (continuation)] @comment.line.sofistik
