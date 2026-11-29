// Copyright (C) 2026 Pelagic Games

(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  const arities = { add: 2, subtract: 2, multiply: 2, divide: 2, power: 2, modulo: 2,
    successor: 1, square: 1, identity: 1, duplicate: 1, apply: 2, compose: 2 };
  const names = { add: "+", subtract: "-", multiply: "\u00d7", divide: "\u00f7", power: "power",
    modulo: "mod", successor: "succ", square: "square", identity: "pass", duplicate: "copy",
    apply: "apply", compose: "compose" };

  function gcd(a, b) {
    a = a < 0n ? -a : a;
    b = b < 0n ? -b : b;
    while (b) [a, b] = [b, a % b];
    return a;
  }

  function number(n, d = 1n) {
    n = BigInt(n);
    d = BigInt(d);
    if (!d) throw new Error("Division by zero.");
    if (d < 0n) { n = -n; d = -d; }
    const factor = gcd(n, d);
    return { kind: "number", n: n / factor, d: d / factor };
  }

  const symbol = (name) => ({ kind: "symbol", name });
  const call = (op, args) => ({ kind: "call", op, args });
  const fn = (parameters, body) => ({ kind: "function", parameters, body });
  const isNumber = (value) => value.kind === "number";

  function symbols(expression, includeBound = false) {
    if (expression.kind === "symbol") return new Set([expression.name]);
    if (expression.kind === "call") return new Set(expression.args.flatMap((arg) => [...symbols(arg, includeBound)]));
    if (expression.kind === "function") {
      const names = symbols(expression.body, includeBound);
      expression.parameters.forEach((parameter) => includeBound ? names.add(parameter) : names.delete(parameter));
      return names;
    }
    return new Set();
  }

  function substitute(expression, bindings) {
    if (expression.kind === "symbol") return bindings[expression.name] || expression;
    if (expression.kind === "call") return call(expression.op, expression.args.map((arg) => substitute(arg, bindings)));
    if (expression.kind === "function") {
      const outer = { ...bindings };
      expression.parameters.forEach((parameter) => delete outer[parameter]);
      const free = new Set(Object.values(outer).flatMap((value) => [...symbols(value)]));
      const used = new Set([...symbols(expression, true), ...free, ...Object.keys(outer)]);
      const renames = {};
      const parameters = expression.parameters.map((parameter) => {
        if (!free.has(parameter)) return parameter;
        let index = 1;
        while (used.has(`$bound${index}`)) index += 1;
        const name = `$bound${index}`;
        used.add(name);
        renames[parameter] = symbol(name);
        return name;
      });
      const body = Object.keys(renames).length ? substitute(expression.body, renames) : expression.body;
      return fn(parameters, substitute(body, outer));
    }
    return expression;
  }

  function fraction(op, a, b) {
    if (op === "add") return number(a.n * b.d + b.n * a.d, a.d * b.d);
    if (op === "subtract") return number(a.n * b.d - b.n * a.d, a.d * b.d);
    if (op === "multiply") return number(a.n * b.n, a.d * b.d);
    if (op === "divide") return number(a.n * b.d, a.d * b.n);
    if (op === "modulo") {
      if (a.d !== 1n || b.d !== 1n) throw new Error("Modulo needs integer inputs.");
      if (!b.n) throw new Error("Modulo by zero.");
      return number(a.n % b.n);
    }
    if (op === "power") {
      if (b.d !== 1n || b.n < -64n || b.n > 64n) throw new Error("Use an integer exponent between -64 and 64.");
      if (b.n < 0n) return number(a.d ** -b.n, a.n ** -b.n);
      return number(a.n ** b.n, a.d ** b.n);
    }
    throw new Error(`Unknown arithmetic operation: ${op}`);
  }

  function reduce(expression) {
    if (expression.kind !== "call") return expression;
    const args = expression.args.map(reduce);
    const [a, b] = args;
    const op = expression.op;
    if (op === "identity" || op === "duplicate") return a;
    if (op === "successor") return reduce(call("add", [a, number(1)]));
    if (op === "square") return reduce(call("power", [a, number(2)]));
    if (op === "apply") {
      if (a.kind !== "function" || a.parameters.length !== 1) throw new Error("Apply needs a one-input operator followed by its argument.");
      return reduce(substitute(a.body, { [a.parameters[0]]: b }));
    }
    if (op === "compose") {
      if (args.some((arg) => arg.kind !== "function" || arg.parameters.length !== 1)) {
        throw new Error("Compose needs two one-input operators.");
      }
      const parameter = "$composed";
      const inner = substitute(b.body, { [b.parameters[0]]: symbol(parameter) });
      return fn([parameter], substitute(a.body, { [a.parameters[0]]: inner }));
    }
    if (op === "prime") {
      if (!isNumber(a)) return call(op, args);
      if (a.d !== 1n || a.n < 1n || a.n > 1000n) throw new Error("Prime generators support indices 1 to 1000.");
      let count = 0;
      for (let candidate = 2; ; candidate += 1) {
        let prime = true;
        for (let divisor = 2; divisor * divisor <= candidate; divisor += 1) {
          if (candidate % divisor === 0) { prime = false; break; }
        }
        if (prime && ++count === Number(a.n)) return number(candidate);
      }
    }
    if (!Object.hasOwn(arities, op)) throw new Error(`Unknown operation: ${op}`);
    if (args.length !== arities[op]) throw new Error(`Incorrect input count for ${op}.`);
    if (args.some((arg) => arg.kind === "function")) throw new Error("Arithmetic needs values, not operators. Use Apply or Compose.");
    if (op === "divide" && isNumber(b) && b.n === 0n) throw new Error("Division by zero.");
    if (op === "modulo" && isNumber(b) && b.n === 0n) throw new Error("Modulo by zero.");
    if (args.every(isNumber)) return fraction(op, a, b);
    return call(op, args);
  }

  // Bounded polynomial normalisation makes equivalent symbolic goals compare exactly.
  function polynomial(expression) {
    if (isNumber(expression)) return new Map([["[]", expression]]);
    if (expression.kind === "symbol") return new Map([[JSON.stringify([expression.name]), number(1)]]);
    if (expression.kind !== "call") return null;
    const [a, b] = expression.args.map(polynomial);
    if (!a || !b) return null;
    const compact = (poly) => {
      const entries = [...poly].filter(([, coefficient]) => coefficient.n !== 0n);
      return new Map(entries.length ? entries : [["[]", number(0)]]);
    };
    const add = (left, right, sign = 1) => {
      const result = new Map(left);
      for (const [key, coefficient] of right) {
        result.set(key, fraction("add", result.get(key) || number(0),
          fraction("multiply", number(sign), coefficient)));
      }
      return compact(result);
    };
    const multiply = (left, right) => {
      const result = new Map();
      for (const [aKey, aValue] of left) for (const [bKey, bValue] of right) {
        const symbols = [...JSON.parse(aKey), ...JSON.parse(bKey)].sort();
        if (symbols.length > 12 || result.size > 128) return null;
        const key = JSON.stringify(symbols);
        result.set(key, fraction("add", result.get(key) || number(0), fraction("multiply", aValue, bValue)));
      }
      return compact(result);
    };
    if (expression.op === "add") return add(a, b);
    if (expression.op === "subtract") return add(a, b, -1);
    if (expression.op === "multiply") return multiply(a, b);
    if (expression.op === "divide" && b.size === 1 && b.has("[]")) {
      if (b.get("[]").n === 0n) throw new Error("Division by zero.");
      return new Map([...a].map(([key, value]) => [key, fraction("divide", value, b.get("[]"))]));
    }
    if (expression.op === "power" && b.size === 1 && b.has("[]")) {
      const exponent = b.get("[]");
      if (exponent.d !== 1n || exponent.n < 0n || exponent.n > 8n) return null;
      let result = new Map([["[]", number(1)]]);
      for (let i = 0; i < Number(exponent.n); i += 1) {
        result = multiply(result, a);
        if (!result) return null;
      }
      return result;
    }
    return null;
  }

  function fromPolynomial(poly) {
    const terms = [...poly].filter(([, coefficient]) => coefficient.n !== 0n)
      .sort(([a], [b]) => JSON.parse(b).length - JSON.parse(a).length || a.localeCompare(b));
    if (!terms.length) return number(0);
    const expressions = terms.map(([key, coefficient]) => {
      const symbols = JSON.parse(key);
      if (!symbols.length) return coefficient;
      let product = symbol(symbols[0]);
      symbols.slice(1).forEach((name) => { product = call("multiply", [product, symbol(name)]); });
      return coefficient.n === coefficient.d ? product : call("multiply", [coefficient, product]);
    });
    return expressions.reduce((a, b) => call("add", [a, b]));
  }

  function simplifyOrdered(expression) {
    if (expression.kind === "function") return fn(expression.parameters, simplifyOrdered(expression.body));
    const normal = expression.kind === "call" ? call(expression.op, expression.args.map(simplifyOrdered)) : expression;
    const reduced = reduce(normal);
    return reduced.kind === "function" ? fn(reduced.parameters, simplifyOrdered(reduced.body)) : reduced;
  }

  function simplify(expression) {
    if (expression.kind === "function") return simplifyOrdered(expression);
    const normal = expression.kind === "call" ? call(expression.op, expression.args.map(simplify)) : expression;
    const reduced = reduce(normal);
    if (reduced.kind === "function") return simplifyOrdered(reduced);
    const poly = polynomial(reduced);
    return poly ? fromPolynomial(poly) : reduced;
  }

  function equivalent(a, b, ordered = false) {
    a = ordered ? simplifyOrdered(a) : simplify(a);
    b = ordered ? simplifyOrdered(b) : simplify(b);
    if (a.kind === "function" && b.kind === "function") {
      if (a.parameters.length !== b.parameters.length) return false;
      const used = new Set([...symbols(a, true), ...symbols(b, true)]);
      const parameters = a.parameters.map(() => {
        let index = 1;
        while (used.has(`$equal${index}`)) index += 1;
        const name = `$equal${index}`;
        used.add(name);
        return name;
      });
      const rename = (expression) => substitute(expression.body,
        Object.fromEntries(expression.parameters.map((parameter, index) => [parameter, symbol(parameters[index])])));
      return equivalent(rename(a), rename(b), true);
    }
    if (ordered && a.kind === "call" && b.kind === "call") {
      return a.op === b.op && a.args.length === b.args.length
        && a.args.every((arg, index) => equivalent(arg, b.args[index], true));
    }
    return key(a) === key(b);
  }

  function key(expression) {
    return JSON.stringify(expression, (_, value) => typeof value === "bigint" ? value.toString() : value);
  }

  function format(expression) {
    if (isNumber(expression)) return expression.d === 1n ? String(expression.n) : `${expression.n}/${expression.d}`;
    if (expression.kind === "symbol") {
      if (expression.name === "$n") return "n";
      if (expression.name.startsWith("$")) return expression.name === "$composed" ? "a" : expression.name.slice(1);
      return expression.name;
    }
    if (expression.kind === "function") return `(${expression.parameters.map((p) => format(symbol(p))).join(", ")}) \u21a6 ${format(expression.body)}`;
    const [a, b] = expression.args;
    const op = expression.op;
    const wrap = (arg) => arg.kind === "call" ? `(${format(arg)})` : format(arg);
    if (op === "add") return `${format(a)} + ${format(b)}`;
    if (op === "subtract") return `${wrap(a)} - ${wrap(b)}`;
    if (op === "multiply") return `${wrap(a)}\u00b7${wrap(b)}`;
    if (op === "divide") return `${wrap(a)}/${wrap(b)}`;
    if (op === "power") return `${wrap(a)}^${wrap(b)}`;
    return `${names[op] || op}(${expression.args.map(format).join(", ")})`;
  }

  function pattern(name) {
    const n = symbol("$n");
    if (name === "count") return n;
    if (name === "odd") return call("subtract", [call("multiply", [number(2), n]), number(1)]);
    if (name === "squares") return call("square", [n]);
    if (name === "triangles") return call("divide", [call("multiply", [n, call("add", [n, number(1)])]), number(2)]);
    if (name === "primes") return call("prime", [n]);
    throw new Error(`Unknown generator pattern: ${name}`);
  }

  root.OperatrixMath = { arities, names, number, symbol, call, fn, substitute, simplify, simplifyOrdered, equivalent, format, pattern };
  if (typeof module !== "undefined") module.exports = root.OperatrixMath;
})();
