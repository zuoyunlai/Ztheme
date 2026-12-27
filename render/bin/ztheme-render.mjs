#!/usr/bin/env node
import { runCli } from "../src/cli.mjs";

runCli(process.argv.slice(2)).catch((error) => {
  console.error("ztheme-render 运行失败：" + String((error && error.message) || error));
  process.exit(2);
});
