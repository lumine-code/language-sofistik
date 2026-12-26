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

; A function name may share its token with a preceding operator or argument.
; Match only the final identifier before a call, including mixed-case names.
([(bare_value) (parenthesized_content) (hash_argument_content)] @support.function.math.sofistik
  . [(parenthesized_expression) (sequence_generator)]
  (#is-not? test.descendantOfType formatted_value)
  (#set! adjust.startAndEndAroundFirstMatchOf "(?<![A-Za-z0-9_])(?i:ABS|ACOS|ASIN|ATAN|ATAN2|ATN|COS|COSH|COT|DIV|EXP|INT|KWH|KWL|LGT|LIT|LN|LOG|LOG10|MAX|MIN|MOD|ROUND|SIGN|SIN|SINH|SQR|SQRT|TAN|TANH|TRUNC)$"))

; In a macro such as TAN($(angle)), the preprocessor keeps the opening
; parenthesis on the literal immediately before the substitution.
((preprocessor_literal) @support.function.math.sofistik
  (#is? test.typeAt "nextNamedSibling dollar_variable hash_variable")
  (#set! adjust.startAndEndAroundFirstMatchOf "(?<![A-Za-z0-9_])(?i:ABS|ACOS|ASIN|ATAN|ATAN2|ATN|COS|COSH|COT|DIV|EXP|INT|KWH|KWL|LGT|LIT|LN|LOG|LOG10|MAX|MIN|MOD|ROUND|SIGN|SIN|SINH|SQR|SQRT|TAN|TANH|TRUNC)(?=\\(\\s*$)"))

; A formatted substitution belongs entirely to the variable, even when it
; contains arithmetic or a numeric format specification.
((expression_number) @constant.numeric.sofistik
  (#is-not? test.descendantOfType formatted_value))
((expression_unit) @constant.other.sofistik
  (#is-not? test.descendantOfType formatted_value))

; A leading sign belongs to the first operand, unlike a binary + or -.
([
  (parenthesized_expression . (parenthesized_content) @constant.numeric.sofistik)
  (hash_arguments . (hash_argument_content) @constant.numeric.sofistik)
  (generator_part . (generator_literal) @constant.numeric.sofistik)
]
  (#is-not? test.descendantOfType formatted_value)
  (#match? @constant.numeric.sofistik "^\\s*[+-](?:\\d|\\.\\d)")
  (#set! adjust.startAndEndAroundFirstMatchOf "[+-]"))

; After an assignment or another operator the sign is unary, as in X=-2.
((operator_expression) @constant.numeric.sofistik
  (#match? @constant.numeric.sofistik "^[+-]$")
  (#is? test.typeAt "previousNamedSibling expression operator_expression generic_expression")
  (#is? test.matchAt "nextNamedSibling ^[.0-9]"))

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
