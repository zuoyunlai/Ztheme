/**
 * 「当前主题」提及的唯一来源。
 *
 * 编辑器手打 @ 与程序化拼的变体提示必须用同一个 label：content 里的
 * `@<label>` 是回读时定位提及的唯一依据，两边不一致会让提及在编辑重发时丢失，
 * 也会让发给模型的 prompt 里出现对不上的引用。
 */
export const CURRENT_THEME_MENTION_ID = "editor:current-changes";
export const CURRENT_THEME_MENTION_LABEL = "当前主题";
