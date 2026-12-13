import assert from "node:assert/strict";
import { test } from "node:test";

import { faqJsonLd, serializeJsonLd } from "../lib/json-ld";

test("FAQ JSON-LD 映射问题与答案", () => {
  const ld = faqJsonLd([{ question: "免费吗？", answer: "免费。" }]);
  const question = ld.mainEntity[0];
  assert.ok(question);
  assert.equal(ld["@context"], "https://schema.org");
  assert.equal(ld["@type"], "FAQPage");
  assert.equal(question["@type"], "Question");
  assert.equal(question.name, "免费吗？");
  assert.deepEqual(question.acceptedAnswer, {
    "@type": "Answer",
    text: "免费。",
  });
});

test("序列化 JSON-LD 时转义尖括号", () => {
  assert.equal(serializeJsonLd({ text: "</script>" }), '{"text":"\\u003c/script>"}');
});
