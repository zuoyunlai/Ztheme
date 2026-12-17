/**
 * 脚本命令行参数解析：`--flag` 与 `--name value` 的统一读取。
 *
 * @param {string[]} [argv] 默认取 process.argv.slice(2)
 */
export function createArgv(argv = process.argv.slice(2)) {
  const has = (name) => argv.includes(name);
  const valueOf = (name) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const valueOr = (name, fallback) => valueOf(name) ?? fallback;
  return { argv, has, valueOf, valueOr };
}
