import { getPref, clearPref } from '../utils/prefs';
import { getString } from '../utils/locale';

export const BASE_URL = 'https://putongdoc.com';
const TOKEN_REALM = 'PT_Document_API_Token';
// Realms used before the rename; read and migrate them so existing tokens keep working.
const LEGACY_TOKEN_REALMS = ['PT Document API Token', 'PutongDoc API Token'];

// Zotero 11 (Gecko 153) removed the synchronous login APIs, while older Zotero releases lack
// some of the async replacements, so prefer the async methods and fall back when missing.
type LoginManager = Omit<typeof Services.logins, 'searchLoginsAsync'> & {
  searchLoginsAsync?(matchData: { origin: string; httpRealm: string }): Promise<nsILoginInfo[]>;
  removeLoginAsync?(login: nsILoginInfo): Promise<void>;
  modifyLoginAsync?(oldLogin: nsILoginInfo, newLogin: nsILoginInfo): Promise<void>;
};

function loginManager() {
  return Services.logins as unknown as LoginManager;
}

async function findLogins(realm: string): Promise<nsILoginInfo[]> {
  const logins = loginManager();
  if (logins.searchLoginsAsync)
    return logins.searchLoginsAsync({ origin: BASE_URL, httpRealm: realm });
  return logins.findLogins(BASE_URL, '', realm);
}

async function removeLogin(login: nsILoginInfo): Promise<void> {
  const logins = loginManager();
  if (logins.removeLoginAsync) await logins.removeLoginAsync(login);
  else logins.removeLogin(login);
}

async function modifyLogin(oldLogin: nsILoginInfo, newLogin: nsILoginInfo): Promise<void> {
  const logins = loginManager();
  if (logins.modifyLoginAsync) await logins.modifyLoginAsync(oldLogin, newLogin);
  else logins.modifyLogin(oldLogin, newLogin);
}

/** Keep credentials out of plain-text preferences and task persistence. */
export async function getApiToken(): Promise<string> {
  await Services.logins.initializationPromise;
  const legacy = getPref('authkey');
  if (legacy) {
    await saveApiToken(legacy);
    clearPref('authkey');
  }
  const envToken = Services.env.get('PUTONGDOC_API_TOKEN');
  let token = envToken || (await findLogins(TOKEN_REALM))[0]?.password || '';
  if (!envToken && !token) {
    let legacyToken = '';
    for (const realm of LEGACY_TOKEN_REALMS) {
      legacyToken = (await findLogins(realm))[0]?.password || '';
      if (legacyToken) break;
    }
    if (legacyToken) {
      token = legacyToken;
      await saveApiToken(legacyToken);
    }
  }
  if (!/^pt_\S+$/.test(token)) throw new Error(getString('api-token-required'));
  return token;
}

export async function saveApiToken(value: string): Promise<void> {
  const token = value.trim();
  if (token && !/^pt_\S+$/.test(token)) throw new Error(getString('api-token-required'));
  await Services.logins.initializationPromise;
  const existing = await findLogins(TOKEN_REALM);
  const legacyExisting: nsILoginInfo[] = [];
  for (const realm of LEGACY_TOKEN_REALMS) legacyExisting.push(...(await findLogins(realm)));
  let stale = [...existing, ...legacyExisting];
  if (token) {
    const login = Cc['@mozilla.org/login-manager/loginInfo;1'].createInstance(Ci.nsILoginInfo);
    login.init(BASE_URL, null as unknown as string, TOKEN_REALM, 'api-token', token, '', '');
    if (existing.length) await modifyLogin(existing[0], login);
    else await Services.logins.addLoginAsync(login);
    // Drop the pre-rename entries once the token has been migrated.
    stale = legacyExisting;
  }
  for (const login of stale) await removeLogin(login);
  clearPref('authkey');
}
