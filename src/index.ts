import en from '../locale/en.json';
import zh from '../locale/zh.json';

export const meta = {
  title: { en: en.meta.title, zh: zh.meta.title },
  description: { en: en.meta.description, zh: zh.meta.description },
};

/**
 * The Host loads this row and discovers its browser companion from dsh.client.
 * Background preferences and images stay in the browser or Desktop WebView.
 */
export function apply(): void {}
