import assert from "node:assert/strict";
import test from "node:test";

import { optimizeSvgContent, validateSvgContent } from "../utils/ai/image-upload";

/**
 * 上传 SVG 前的危险内容拦截。
 *
 * SVG 是唯一允许上传的「可执行」图片格式：内联脚本、事件属性、javascript:
 * URL 与 iframe/object/embed 都能在用户看到预览时执行或外联。校验失败即拒绝，
 * 不做「清洗后再放行」——清洗容易漏，拒绝不会。
 */

test("普通 SVG 通过", () => {
  assert.equal(
    validateSvgContent('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'),
    true
  );
});

test("大小写不敏感：大写标签与属性同样能识别", () => {
  assert.equal(validateSvgContent("<SVG><RECT/></SVG>"), true);
  assert.equal(validateSvgContent("<SCRIPT>alert(1)</SCRIPT>"), false);
  assert.equal(validateSvgContent('<svg><circle ONLOAD="x()"/></svg>'), false);
});

test("缺少 <svg 根标签直接拒绝", () => {
  assert.equal(validateSvgContent("<html><body>hi</body></html>"), false);
  assert.equal(validateSvgContent("just text"), false);
  assert.equal(validateSvgContent(""), false);
});

test("脚本、javascript: 与事件属性被拦截", () => {
  assert.equal(validateSvgContent("<svg><script>alert(1)</script></svg>"), false);
  assert.equal(validateSvgContent('<svg><a href="javascript:alert(1)">x</a></svg>'), false);
  assert.equal(validateSvgContent('<svg onload="alert(1)"/>'), false);
  assert.equal(validateSvgContent("<svg><rect onclick = 'x()'/></svg>"), false);
});

test("embed / object / iframe 嵌套被拦截", () => {
  assert.equal(validateSvgContent('<svg><embed src="x.swf"/></svg>'), false);
  assert.equal(validateSvgContent('<svg><object data="x"/></svg>'), false);
  assert.equal(validateSvgContent('<svg><iframe src="x"/></svg>'), false);
});

test("词形相近但不构成标签的内容放行（只拦真实标签）", () => {
  assert.equal(validateSvgContent('<svg><text>embed object iframe</text></svg>'), true);
  assert.equal(validateSvgContent('<svg><rect fill="url(#embed)"/></svg>'), true);
});

test("optimizeSvgContent 去注释、压空白并裁剪首尾", () => {
  const input = `  <svg>
    <!-- 生成器注释 -->
    <rect />
  </svg>  `;
  assert.equal(optimizeSvgContent(input), "<svg><rect /></svg>");
});

test("optimizeSvgContent 对无注释输入只做空白压缩", () => {
  assert.equal(optimizeSvgContent("<svg>\n\t<path />\n</svg>"), "<svg><path /></svg>");
});
