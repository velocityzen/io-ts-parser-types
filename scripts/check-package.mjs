// Loads the built package the way a consumer would: through the exports map,
// with Node's own ESM and CommonJS loaders, and decodes a value with each.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const esm = await import("io-ts-parser-types");
const cjs = require("io-ts-parser-types");

const names = [
  "Decimal",
  "DecimalFromPercentString",
  "TrimmedString",
  "ZeroFromNull",
  "booleanFrom",
  "codecTypeFromSeparatedValues",
  "codecTypeFromString",
  "decimalFrom",
  "decodeEncodeOrUndefined",
  "decodeOrUndefined",
  "floatFrom",
  "integerFrom",
  "matchPartial",
  "nullFrom",
  "typeFromRegexp",
  "typeFromSeparatedValues",
  "typeFromString",
];

function check(loader, condition, what) {
  if (!condition) {
    throw new Error(`${loader}("io-ts-parser-types"): ${what}`);
  }
}

for (const [loader, lib] of [
  ["import", esm],
  ["require", cjs],
]) {
  for (const name of names) {
    check(loader, lib[name] !== undefined, `${name} is missing`);
  }

  const row = lib.codecTypeFromString(
    {
      id: { position: [0, 4], codec: lib.integerFrom() },
      price: { position: [4, 14], codec: lib.decimalFrom({ decimals: 2 }) },
      active: {
        position: [14, 15],
        codec: lib.booleanFrom({ true: "t", false: "f" }),
      },
    },
    "Row",
  );
  const decoded = row.decode("  42   1,234.5t");
  check(loader, decoded._tag === "Right", "fixed-width decode failed");
  const { id, price, active } = decoded.right;
  check(loader, id === 42 && active === true, "fixed-width fields are wrong");
  check(
    loader,
    lib.Decimal.isDecimal(price) && price.toFixed() === "1234.5",
    "decimalFrom did not give the package's Decimal",
  );
  check(
    loader,
    row.encode(decoded.right) === "  421234.5    t",
    "fixed-width encode failed",
  );

  const csv = lib.typeFromSeparatedValues(
    ",",
    {
      name: { position: 0, codec: lib.TrimmedString },
      share: { position: 1, codec: lib.DecimalFromPercentString },
    },
    "Csv",
  );
  const line = csv.decode(" a , 12.5% ");
  check(
    loader,
    line._tag === "Right" &&
      line.right.name === "a" &&
      line.right.share === 0.125,
    "separated-values decode failed",
  );
}

console.log("loaded io-ts-parser-types with import and require");
