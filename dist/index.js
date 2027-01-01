// locale/en.json
var en_default = {
  meta: {
    title: "Backgrounds",
    description: "Set independent wallpapers and slideshows for the entire window, chat and sidebars."
  }
};

// locale/zh.json
var zh_default = {
  meta: {
    title: "\u80CC\u666F\u8BBE\u7F6E",
    description: "\u4E3A\u5168\u5C40\u3001\u804A\u5929\u533A\u57DF\u548C\u4FA7\u8FB9\u680F\u5206\u522B\u8BBE\u7F6E\u58C1\u7EB8\u4E0E\u8F6E\u64AD\u3002"
  }
};

// src/index.ts
var meta = {
  title: { en: en_default.meta.title, zh: zh_default.meta.title },
  description: { en: en_default.meta.description, zh: zh_default.meta.description }
};
function apply() {
}
export {
  apply,
  meta
};
