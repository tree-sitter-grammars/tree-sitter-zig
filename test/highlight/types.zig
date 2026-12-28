/// Documentation
// <- comment.documentation

const color = enum { red };
//    ^ type
//                   ^ constant

fn f(a: color, b: ?*const std.mem.foo, c: []foo) err!foo {
//   ^ variable.parameter
//      ^ type
//                        ^ variable
//                            ^ variable.member
//                                ^ type
//                                          ^ type
//                                               ^ type
//                                                   ^ type
    const x: foo = y;
    //    ^ variable
    //       ^ type
    //             ^ variable
    return foo{ .z = x };
    //     ^ type
    //           ^ variable.member
}
