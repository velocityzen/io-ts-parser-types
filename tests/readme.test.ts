// Every ```ts block in README.md is type-checked against lib/ and run, with
// "io-ts-parser-types" resolving to lib/index.ts. Each block is a module of
// its own, with its imports.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as E from "fp-ts/lib/Either.js";
import * as t from "io-ts";
import { PathReporter } from "io-ts/lib/PathReporter.js";
import * as ioTsTypes from "io-ts-types";
import ts from "typescript";
import { describe, expect, test } from "vitest";
import * as lib from "../lib";

const modules: Record<string, unknown> = {
  "fp-ts/lib/Either.js": E,
  "io-ts": t,
  "io-ts-parser-types": lib,
  "io-ts-types": ioTsTypes,
  "io-ts/lib/PathReporter.js": { PathReporter },
  "node:assert/strict": assert,
};

interface Block {
  heading: string;
  file: string;
  source: string;
}

function readmeBlocks(): Block[] {
  const readme = readFileSync("README.md", "utf8");
  const blocks: Block[] = [];
  let heading = "README";
  for (const part of readme.split(/^(```ts\n[\s\S]*?^```)$/m)) {
    const code = /^```ts\n([\s\S]*?)^```$/m.exec(part);
    if (code === null) {
      const headings = part.match(/^#+ .*$/gm);
      heading = headings?.at(-1)?.replace(/^#+ /, "") ?? heading;
      continue;
    }

    blocks.push({
      heading: `${heading} #${String(blocks.length + 1)}`,
      file: path.resolve(`README.block${String(blocks.length + 1)}.ts`),
      source: code[1],
    });
  }

  return blocks;
}

function typeErrors(blocks: Block[]): string[] {
  const config = ts.getParsedCommandLineOfConfigFile(
    "tsconfig.eslint.json",
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(
          ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
        );
      },
    },
  );
  if (config === undefined) {
    throw new Error("tsconfig.eslint.json could not be read");
  }

  const options: ts.CompilerOptions = {
    ...config.options,
    noEmit: true,
    // an example may declare a value only to show its type
    noUnusedLocals: false,
    paths: { "io-ts-parser-types": [path.resolve("lib/index.ts")] },
  };
  const sources = new Map(blocks.map((block) => [block.file, block.source]));
  const host = ts.createCompilerHost(options);
  const fileExists = host.fileExists.bind(host);
  const getSourceFile = host.getSourceFile.bind(host);
  const readFile = host.readFile.bind(host);
  host.fileExists = (file) => sources.has(file) || fileExists(file);
  host.readFile = (file) => sources.get(file) ?? readFile(file);
  host.getSourceFile = (file, language, ...rest) => {
    const source = sources.get(file);
    return source === undefined
      ? getSourceFile(file, language, ...rest)
      : ts.createSourceFile(file, source, language);
  };

  const program = ts.createProgram([...sources.keys()], options, host);
  return ts.getPreEmitDiagnostics(program).flatMap((diagnostic) => {
    const { file } = diagnostic;
    const block = blocks.find((b) => b.file === file?.fileName);
    if (file === undefined || block === undefined) {
      return [];
    }

    const { line } = ts.getLineAndCharacterOfPosition(
      file,
      diagnostic.start ?? 0,
    );
    const message = ts.flattenDiagnosticMessageText(
      diagnostic.messageText,
      "\n",
    );
    return [`${block.heading}, line ${String(line + 1)}: ${message}`];
  });
}

function run(block: Block): void {
  const { outputText } = ts.transpileModule(block.source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const require = (name: string): unknown => {
    if (!(name in modules)) {
      throw new Error(
        `${block.heading} imports ${name}, which the README test doesn't provide`,
      );
    }

    return modules[name];
  };

  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the README's own examples
  const evaluate = new Function("require", "exports", outputText) as (
    require: (name: string) => unknown,
    exports: object,
  ) => void;
  evaluate(require, {});
}

describe("README", () => {
  const blocks = readmeBlocks();

  test("has examples", () => {
    expect(blocks.length).toBeGreaterThan(5);
  });

  test("examples type-check", () => {
    expect(typeErrors(blocks)).toEqual([]);
  }, 60_000);

  for (const block of blocks) {
    test(`example runs: ${block.heading}`, () => {
      run(block);
    });
  }
});
