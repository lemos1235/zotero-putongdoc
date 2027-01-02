export const REPOSITORY_URL = 'https://github.com/lemos1235/zotero-putongdoc';
export const ISSUES_URL = `${REPOSITORY_URL}/issues`;

// Tag added to every imported translation result attachment, in the interface language.
const RESULT_TAG = { zh: 'PT 译文', en: 'PT Translation' };
// Tags used by earlier versions.
const LEGACY_RESULT_TAGS = ['PT_Document_translated', 'PutongDoc_translated'];

export function getResultTag(interfaceLanguage: string) {
  return interfaceLanguage.startsWith('zh') ? RESULT_TAG.zh : RESULT_TAG.en;
}

// Any of these marks an attachment as a translation result, whichever language created it.
export const RESULT_TAGS = [...Object.values(RESULT_TAG), ...LEGACY_RESULT_TAGS];
