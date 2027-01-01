// node translate.check.mjs — 번호가 어긋나거나 빠진 응답이 다른 글의 제목으로 들어가지 않는지 확인
import assert from "node:assert";
import { parseNumbered } from "./src/translate.ts";

assert.deepEqual(parseNumbered("1. 가\n2. 나", ["a", "b"]), ["가", "나"]);
assert.deepEqual(parseNumbered("2. 나\n\n잡담\n9. 범위 밖", ["a", "b"]), [null, "나"]);
assert.deepEqual(parseNumbered("1. 2026. 정리\n1. 중복", ["a"]), ["2026. 정리"]);
assert.deepEqual(parseNumbered("1. " + "x".repeat(500), ["a"]), [null]);
assert.deepEqual(parseNumbered("", ["a"]), [null]);
console.log("ok");
