/**
 * @file Zig grammar for tree-sitter
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  LOGICAL_OR: 1,
  LOGICAL_AND: 2,
  EQUAL: 3,
  BITWISE: 4,
  SHIFT: 5,
  ADD: 6,
  MULTIPLY: 7,
  UNARY: 8,
};

const builtinTypes = [
  'bool',
  'f16',
  'f32',
  'f64',
  'f80',
  'f128',
  'void',
  'type',
  'anyerror',
  'anyopaque',
  'anytype',
  'noreturn',
  'isize',
  'usize',
  'comptime_int',
  'comptime_float',
  'c_char',
  'c_short',
  'c_ushort',
  'c_int',
  'c_uint',
  'c_long',
  'c_ulong',
  'c_longlong',
  'c_ulonglong',
  'c_longdouble',
  /[iu][0-9]+/,
];

/**
 * Types are listed in both `expression` and `type_expression`, since using one in the other makes trees larger and
 * parsing slower.
 *
 * @param {GrammarSymbols<string>} $
 *
 * @returns {RuleOrLiteral[]}
 */
const types = $ => [
  $.nullable_type,
  $.anyframe_type,
  $.slice_type,
  $.pointer_type,
  $.array_type,
  $.error_union_type,
  alias($._function_prototype, $.function_signature),
  $._primary_expression,
];

export default grammar({
  name: 'zig',

  conflicts: $ => [
    // `inline` can belong to a switch case or to a loop in it
    [$.for_expression],
    [$.while_expression],
    // `[a: {}]` starts with a label, but `[a:b]` has a sentinel
    [$.block_label, $._primary_expression],
    [$.block_label, $.boolean],
  ],

  extras: $ => [
    $.comment,
    /\s/,
  ],

  inline: $ => [
    $._field_name,
    $._special_name,
    $._expression_or_assignment,
    $._statement_expression,
  ],

  supertypes: $ => [
    $.statement,
    $.expression,
    $.type_expression,
  ],

  word: $ => $.identifier,

  rules: {
    source_file: $ => optional($._container_members),

    _container_members: $ => choice(
      seq(
        repeat1(choice(
          $.test_declaration,
          $.comptime_declaration,
          $.variable_declaration,
          $.function_declaration,
          $.using_namespace_declaration,
          seq($.container_field, ','),
        )),
        optional($.container_field),
      ),
      $.container_field,
    ),

    test_declaration: $ => seq(
      optional('pub'),
      'test',
      optional(choice($.string, $._name)),
      $.block,
    ),

    comptime_declaration: $ => prec(1, seq(
      optional('pub'),
      'comptime',
      $.block,
    )),

    container_field: $ => prec(1, seq(
      optional('comptime'),
      choice(
        seq(
          field('name', $._field_name),
          ':',
          field('type', $._type),
        ),
        field('name', $._bare_field),
        field('type', choice($.type_expression, $.if_type_expression)),
      ),
      optional($.byte_alignment),
      optional($._initializer),
    )),

    // the name of an enum or union field, or the type of a tuple field
    _bare_field: $ => prec(1, choice(
      $._name,
      $.builtin_type,
      $._special_name,
    )),

    _initializer: $ => seq('=', field('value', $.expression)),

    variable_declaration: $ => seq(
      optional('pub'),
      optional(choice(
        'export',
        seq('extern', optional($.string)),
      )),
      optional('threadlocal'),
      $._variable_declaration_header,
      optional($._initializer),
      ';',
    ),

    _local_variable_declaration: $ => seq(
      choice(
        $._variable_declaration_header,
        seq(choice(field('left', $._primary_expression), $._destructuring), ',', $._variable_declaration_header),
      ),
      repeat(seq(',', choice($._variable_declaration_header, field('left', $._primary_expression)))),
      optional($._initializer),
      ';',
    ),

    _destructuring: $ => seq(
      field('left', choice($._primary_expression, $._destructuring)),
      ',',
      field('left', $._primary_expression),
    ),

    _variable_declaration_header: $ => seq(
      choice('const', 'var'),
      field('name', $._name),
      optional(seq(':', field('type', $._type))),
      repeat($._attribute),
    ),

    function_declaration: $ => seq(
      optional('pub'),
      optional(choice(
        'export',
        seq('extern', optional($.string)),
        'inline',
        'noinline',
      )),
      $._function_prototype,
      choice(
        ';',
        field('body', $.block),
      ),
    ),

    _function_prototype: $ => seq(
      'fn',
      optional(field('name', $._name)),
      $._signature,
    ),

    _signature: $ => seq(
      field('parameters', $.parameters),
      repeat($._attribute),
      optional($.calling_convention),
      field('type', choice(
        $._type,
        alias($.inferred_error_union_type, $.error_union_type),
      )),
    ),

    parameters: $ => seq('(', optionalCommaSep($.parameter), ')'),

    parameter: $ => prec(1, choice(
      seq(
        optional(choice('noalias', 'comptime')),
        choice(
          seq(
            field('name', $._field_name),
            ':',
            field('type', $._type),
          ),
          field('type', choice($.type_expression, $.if_type_expression)),
        ),
      ),
      '...',
    )),

    using_namespace_declaration: $ => seq(
      optional('pub'),
      'usingnamespace',
      $.expression,
      ';',
    ),

    block: $ => seq(
      '{',
      repeat($.statement),
      '}',
    ),

    _container_body: $ => seq('{', optional($._container_members), '}'),

    struct_declaration: $ => seq(
      optional(choice('extern', 'packed', 'bitpack')),
      'struct',
      optional($._parenthesized),
      $._container_body,
    ),

    opaque_declaration: $ => seq(
      optional(choice('extern', 'packed', 'bitpack')),
      'opaque',
      $._container_body,
    ),

    enum_declaration: $ => seq(
      optional(choice('extern', 'packed', 'bitpack')),
      'enum',
      optional($._parenthesized),
      $._container_body,
    ),

    union_declaration: $ => seq(
      optional(choice('extern', 'packed', 'bitpack')),
      'union',
      optional(seq(
        '(',
        choice(
          seq('enum', optional($._parenthesized)),
          $.expression,
        ),
        ')',
      )),
      $._container_body,
    ),

    error_set_declaration: $ => seq(
      'error',
      '{',
      optionalCommaSep($._name),
      '}',
    ),

    statement: $ => choice(
      $.comptime_statement,
      $.nosuspend_statement,
      $.suspend_statement,
      $.defer_statement,
      $.errdefer_statement,
      $.expression_statement,
      alias($._local_variable_declaration, $.variable_declaration),
      $.if_statement,
      $.for_statement,
      $.while_statement,
      $.labeled_statement,
      prec(1, $.block),
      prec(1, $.switch_expression),
    ),

    comptime_statement: $ => seq(
      'comptime',
      choice(
        $._block_expr_statement,
        alias($._local_variable_declaration, $.variable_declaration),
      ),
    ),

    nosuspend_statement: $ => seq('nosuspend', $._block_expr_statement),

    suspend_statement: $ => seq('suspend', $._block_expr_statement),

    defer_statement: $ => seq('defer', $._block_expr_statement),

    errdefer_statement: $ => seq('errdefer', optional($.payload), $._block_expr_statement),

    _block_expr_statement: $ => choice(
      $._labeled_block,
      $.expression_statement,
    ),

    _labeled_block: $ => prec(1, choice(
      $.block,
      alias($._block_with_label, $.labeled_statement),
    )),

    _block_with_label: $ => prec(1, seq($.block_label, $.block)),

    labeled_statement: $ => prec(1, seq(
      $.block_label,
      choice($.block, $.for_statement, $.while_statement),
    )),

    expression_statement: $ => seq($._statement_expression, ';'),

    _expression_or_assignment: $ => choice(
      $.expression,
      $.assignment_expression,
    ),

    // Destructuring is only allowed in statements.
    _statement_expression: $ => choice(
      $._expression_or_assignment,
      alias($._destructuring_assignment, $.assignment_expression),
    ),

    if_statement: $ => seq(
      $._if_prefix,
      $._conditional_body,
    ),

    _if_prefix: $ => seq(
      'if',
      '(',
      field('condition', $.expression),
      ')',
      optional($.payload),
    ),

    else_clause: $ => seq(
      'else',
      optional($.payload),
      field('alternative', $.statement),
    ),

    for_statement: $ => seq(
      optional('inline'),
      $._for_prefix,
      $._conditional_body,
    ),

    _for_prefix: $ => seq(
      'for',
      '(',
      optionalCommaSep(choice($.expression, $.range_expression)),
      ')',
      $.payload,
    ),

    while_statement: $ => seq(
      optional('inline'),
      $._while_prefix,
      $._conditional_body,
    ),

    _while_prefix: $ => seq(
      'while',
      '(',
      field('condition', $.expression),
      ')',
      optional($.payload),
      optional(seq(':', '(', field('update', $._statement_expression), ')')),
    ),

    _conditional_body: $ => choice(
      seq(
        field('body', $._labeled_block),
        optional($.else_clause),
      ),
      seq(
        field('body', $._statement_expression),
        choice(';', $.else_clause),
      ),
    ),

    payload: $ => seq('|', optionalCommaSep1(seq(optional('*'), $._name)), '|'),

    _parenthesized: $ => seq('(', $.expression, ')'),

    _attribute: $ => choice($.byte_alignment, $.address_space, $.link_section),

    byte_alignment: $ => seq('align', $._parenthesized),

    address_space: $ => seq('addrspace', $._parenthesized),

    link_section: $ => seq('linksection', $._parenthesized),

    calling_convention: $ => seq('callconv', $._parenthesized),

    expression: $ => choice(
      $.asm_expression,
      $.if_expression,
      $.for_expression,
      $.while_expression,
      $.unary_expression,
      $.binary_expression,
      $.comptime_expression,
      $.async_expression,
      $.await_expression,
      $.nosuspend_expression,
      $.continue_expression,
      $.resume_expression,
      $.return_expression,
      $.break_expression,
      $.try_expression,
      $.catch_expression,
      $.struct_initializer,
      ...types($),
      $.block,
    ),

    asm_expression: $ => seq(
      'asm',
      optional('volatile'),
      '(',
      $.expression,
      optional($.asm_output),
      ')',
    ),
    asm_output: $ => seq(':', optionalCommaSep($.asm_output_item), optional($.asm_input)),
    asm_output_item: $ => seq(
      '[',
      $._name,
      ']',
      choice($.string, $.multiline_string),
      '(',
      choice(seq('->', $._type), $._name),
      ')',
    ),
    asm_input: $ => seq(':', optionalCommaSep($.asm_input_item), optional($.asm_clobbers)),
    asm_input_item: $ => seq(
      '[',
      $._name,
      ']',
      choice($.string, $.multiline_string),
      '(',
      $.expression,
      ')',
    ),
    asm_clobbers: $ => seq(':', optionalCommaSep($.expression)),

    if_expression: $ => prec.right(seq(
      $._if_prefix,
      field('body', $._expression_or_assignment),
      optional($._else_expression),
    )),

    _else_expression: $ => prec.right(seq(
      'else',
      optional($.payload),
      field('alternative', $._expression_or_assignment),
    )),

    // The parts after an optional label and `inline` are separate rules, since the parser would need states for every
    // combination otherwise.
    for_expression: $ => seq(optional($.block_label), optional('inline'), $._for_loop),

    _for_loop: $ => prec.right(seq(
      $._for_prefix,
      field('body', $._expression_or_assignment),
      optional(seq('else', field('alternative', $._expression_or_assignment))),
    )),

    while_expression: $ => seq(optional($.block_label), optional('inline'), $._while_loop),

    _while_loop: $ => prec.right(seq(
      $._while_prefix,
      field('body', $._expression_or_assignment),
      optional($._else_expression),
    )),

    assignment_expression: $ => seq(
      field('left', $._primary_expression),
      field('operator', choice(
        '=', '*=', '*%=', '*|=', '/=', '%=',
        '+=', '+%=', '+|=', '-=', '-%=', '-|=',
        '<<=', '<<|=', '>>=', '&=', '^=', '|=',
      )),
      field('right', $.expression),
    ),

    _destructuring_assignment: $ => seq(
      $._destructuring,
      field('operator', '='),
      field('right', $.expression),
    ),

    unary_expression: $ => prec.left(PREC.UNARY, seq(
      field('operator', choice('!', '~', '-', '-%', '&')),
      field('argument', $.expression),
    )),

    binary_expression: $ => choice(...[
      [PREC.LOGICAL_OR, 'or'],
      [PREC.LOGICAL_AND, 'and'],
      [PREC.EQUAL, '==', '!=', '>', '>=', '<=', '<'],
      [PREC.BITWISE, '&', '^', '|', 'orelse'],
      [PREC.SHIFT, '<<', '>>', '<<|'],
      [PREC.ADD, '+', '-', '++', '+%', '-%', '+|', '-|'],
      [PREC.MULTIPLY, '*', '/', '%', '**', '*%', '*|', '||'],
    ].map(([precedence, ...operators]) => prec.left(precedence, seq(
      field('left', $.expression),
      field('operator', operators.length > 1 ? choice(...operators) : operators[0]),
      field('right', $.expression),
    )))),

    comptime_expression: $ => prec.right(seq('comptime', $.expression)),

    async_expression: $ => prec.right(seq('async', $.expression)),

    await_expression: $ => prec.right(seq('await', $.expression)),

    nosuspend_expression: $ => prec.right(seq('nosuspend', $.expression)),

    continue_expression: $ => prec.right(seq(
      'continue',
      optional($.break_label),
      optional($.expression),
    )),

    resume_expression: $ => prec.right(seq('resume', $.expression)),

    return_expression: $ => prec.right(seq('return', optional($.expression))),

    break_expression: $ => prec.right(seq(
      'break',
      optional($.break_label),
      optional($.expression),
    )),

    try_expression: $ => prec(PREC.UNARY, seq('try', $.expression)),

    catch_expression: $ => prec.left(PREC.BITWISE, seq(
      field('left', $.expression),
      'catch',
      optional($.payload),
      field('right', $.expression),
    )),

    switch_expression: $ => seq(
      optional($.block_label),
      'switch',
      '(',
      field('value', $.expression),
      ')',
      '{',
      optionalCommaSep($.switch_case),
      '}',
    ),
    switch_case: $ => seq(
      $._switch_case_exp,
      '=>',
      optional($.payload),
      field('body', $._expression_or_assignment),
    ),
    _switch_case_exp: $ => seq(
      optional('inline'),
      choice(
        optionalCommaSep1(seq(
          field('pattern', $.expression),
          optional(seq('...', field('pattern', $.expression))),
        )),
        'else',
      ),
    ),

    // All types are expressions as well, except for these two: they contain a type here, and an expression elsewhere.
    _type: $ => choice(
      $.type_expression,
      $.if_type_expression,
      $.comptime_type_expression,
    ),

    type_expression: $ => choice(...types($)),

    _primary_expression: $ => choice(
      $.field_expression,
      $.index_expression,
      $.dereference_expression,
      $.null_coercion_expression,
      $.call_expression,
      $.builtin_function,
      $.anonymous_struct_initializer,
      $.labeled_type_expression,
      $.error_set_declaration,
      $.parenthesized_expression,
      $.character,
      $._name,
      $.float,
      $.integer,
      $.boolean,
      $.error_type,
      'anyframe',
      'unreachable',
      'undefined',
      'null',
      $.string,
      $.multiline_string,
      $.builtin_type,
      $.struct_declaration,
      $.opaque_declaration,
      $.enum_declaration,
      $.union_declaration,
      $.switch_expression,
    ),

    nullable_type: $ => seq('?', $._type),

    anyframe_type: $ => seq('anyframe', '->', $._type),

    slice_type: $ => seq(
      '[',
      optional(seq(
        ':',
        field('sentinel', $.expression),
      )),
      ']',
      repeat(choice(
        $.byte_alignment,
        $.address_space,
        'const',
        'volatile',
        'allowzero',
      )),
      field('type', $._type),
    ),

    pointer_type: $ => seq(
      choice(
        '*',
        seq(
          '[',
          '*',
          optional(choice('c', seq(':', field('sentinel', $.expression)))),
          ']',
        ),
      ),
      repeat(choice(
        $.address_space,
        seq(
          'align',
          '(',
          $.expression,
          optional(seq(':', $.expression, ':', $.expression)),
          ')',
        ),
        'const',
        'volatile',
        'allowzero',
      )),
      field('type', $._type),
    ),

    array_type: $ => seq(
      '[',
      field('length', $.expression),
      optional(seq(':', field('sentinel', $.expression))),
      ']',
      field('type', $._type),
    ),

    inferred_error_union_type: $ => seq('!', field('ok', $._type)),

    error_union_type: $ => seq(
      field('error', $._primary_expression),
      '!',
      field('ok', $._type),
    ),

    field_expression: $ => seq(
      optional(field('object', $._primary_expression)),
      '.',
      field('member', $._name),
    ),

    index_expression: $ => seq(
      field('object', $._primary_expression),
      '[',
      choice(
        field('index', $.expression),
        seq(
          field('index', $.range_expression),
          optional(seq(':', field('sentinel', $.expression))),
        ),
      ),
      ']',
    ),

    dereference_expression: $ => seq($._primary_expression, '.*'),

    null_coercion_expression: $ => seq($._primary_expression, '.?'),

    range_expression: $ => seq(
      field('left', $.expression),
      '..',
      optional(field('right', $.expression)),
    ),

    call_expression: $ => seq(
      field('function', $._primary_expression),
      field('arguments', $.arguments),
    ),

    anonymous_struct_initializer: $ => seq('.', $.initializer_list),

    struct_initializer: $ => seq(field('type', $.type_expression), $.initializer_list),

    initializer_list: $ => seq(
      '{',
      choice(
        optionalCommaSep($.field_initializer),
        optionalCommaSep($.expression),
      ),
      '}',
    ),

    field_initializer: $ => seq(
      '.',
      field('name', $._name),
      '=',
      field('value', $.expression),
    ),

    labeled_type_expression: $ => seq($.block_label, $.block),

    comptime_type_expression: $ => seq('comptime', $._type),

    if_type_expression: $ => prec.right(seq(
      $._if_prefix,
      field('body', $._type),
      optional(seq('else', optional($.payload), field('alternative', $._type))),
    )),

    parenthesized_expression: $ => $._parenthesized,

    block_label: $ => prec.dynamic(1, seq(
      $._field_name,
      ':',
    )),
    break_label: $ => seq(':', $._name),

    arguments: $ => seq('(', optionalCommaSep($.expression), ')'),

    builtin_function: $ => seq(
      $.builtin_identifier,
      $.arguments,
    ),

    string: $ => seq(
      '"',
      repeat(choice(
        alias(token.immediate(prec(1, /[^\\"\n]+/)), $.string_content),
        $.escape_sequence,
      )),
      '"',
    ),

    multiline_string: $ => prec.right(repeat1($._multiline_string_line)),

    _multiline_string_line: $ => seq(
      '\\\\',
      optional(alias(token.immediate(prec(1, /[^\n]+/)), $.string_content)),
    ),

    escape_sequence: _ => token(prec(1, seq(
      '\\',
      choice(
        /[^xuU]/,
        /\d{2,3}/,
        /x[0-9a-fA-F]{2,}/,
        /u\{[0-9a-fA-F]{1,6}\}/,
      ),
    ))),

    character: $ => seq(
      '\'',
      choice(
        alias(/[^'\n]/, $.character_content),
        $.escape_sequence,
      ),
      '\'',
    ),

    integer: _ => {
      const separator = '_';
      const hex = /[0-9A-Fa-f]/;
      const oct = /[0-7]/;
      const bin = /[0-1]/;
      const decimal = /[0-9]/;
      const hexDigits = seq(repeat1(hex), repeat(seq(separator, repeat1(hex))));
      const octDigits = seq(repeat1(oct), repeat(seq(separator, repeat1(oct))));
      const binDigits = seq(repeat1(bin), repeat(seq(separator, repeat1(bin))));
      const decimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));

      return token(choice(
        seq('0x', hexDigits),
        seq('0o', octDigits),
        seq('0b', binDigits),
        decimalDigits,
      ));
    },

    float: _ => {
      const separator = '_';
      const hex = /[0-9A-Fa-f]/;
      const decimal = /[0-9]/;
      const hexDigits = seq(repeat1(hex), repeat(seq(separator, repeat1(hex))));
      const decimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));

      return token(choice(
        seq('0x', hexDigits, '.', hexDigits, optional(seq(/[pP][+-]?/, decimalDigits))),
        seq(decimalDigits, '.', decimalDigits, optional(seq(/[eE][+-]?/, decimalDigits))),
        seq('0x', hexDigits, /[pP][+-]?/, decimalDigits),
        seq(decimalDigits, /[eE][+-]?/, decimalDigits),
      ));
    },

    boolean: _ => choice('true', 'false'),

    builtin_type: _ => token(choice(...builtinTypes)),

    error_type: $ => seq('error', '.', $._name),

    builtin_identifier: _ => /@[A-Za-z_][A-Za-z0-9_]*/,

    identifier: _ => /[A-Za-z_][A-Za-z0-9_]*/,

    _name: $ => choice(
      $.identifier,
      alias('bitpack', $.identifier), // only a keyword since Zig 0.18
      prec(PREC.UNARY + 1, choice( // no longer keywords since Zig 0.15
        alias('async', $.identifier),
        alias('await', $.identifier),
      )),
      alias($._quoted_identifier, $.identifier),
    ),

    // these have a special meaning in expressions
    _special_name: $ => choice(
      alias('undefined', $.identifier),
      alias('null', $.identifier),
      alias('true', $.identifier),
      alias('false', $.identifier),
    ),

    _field_name: $ => choice(
      $._name,
      alias($.builtin_type, $.identifier),
      $._special_name,
    ),

    _quoted_identifier: $ => seq('@', $.string),

    comment: _ => token(seq('//', /.*/)),
  },
});

/**
 * Creates a rule to match optionally match one or more of the rules
 * separated by a comma and optionally ending with a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {ChoiceRule}
 */
function optionalCommaSep(rule) {
  return optional(optionalCommaSep1(rule));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 * and optionally ending with a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function optionalCommaSep1(rule) {
  return seq(commaSep1(rule), optional(','));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}
