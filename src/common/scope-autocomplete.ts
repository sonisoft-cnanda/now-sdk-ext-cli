 
 
import {resolveSessionCredentials, type SessionCredentials} from '@sonisoft/now-sdk-ext-core';

import {credentialAlias} from './credential-mode.js';

export interface ScopeInfo {
  name: string;
  scope: string;
}

interface ScopeRecord {
  name: string;
  scope: string;
}

interface TableAPIResponse {
  result: ScopeRecord[];
}

/**
 * Get authorization header based on credential type
 * @param credential - ServiceNow credential object
 * @returns Authorization header string
 */
function getAuthHeader(credential: SessionCredentials): string {
  if (credential.type === 'basic') {
    return `Basic ${Buffer.from(`${credential.username}:${credential.password}`).toString('base64')}`;
  }

  return `Bearer ${credential.access_token}`;
}

/**
 * Query ServiceNow for available scopes matching a prefix
 * @param authAlias - Authentication alias to use
 * @param prefix - Prefix to filter scopes by
 * @returns Promise resolving to array of scope names
 */
export async function queryScopes(authAlias: string | undefined, prefix: string = ''): Promise<string[]> {
  try {
    const alias = await credentialAlias(authAlias);
    const credential = await resolveSessionCredentials(alias);

    // Query sys_app, not sys_scope: Scripts - Background only runs in global or an
    // application developed on the instance, so store apps would be offered only to be
    // rejected. Global-scoped sys_apps are excluded — exec already offers "global".
    const url = new URL('/api/now/table/sys_app', credential.instanceUrl);
    url.search = new URLSearchParams({
      sysparm_fields: 'scope,name',
      sysparm_limit: '50',
      sysparm_query: `scope!=global${prefix ? `^scopeSTARTSWITH${prefix}^ORnameSTARTSWITH${prefix}` : ''}`
    }).toString();

    const response = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'Authorization': getAuthHeader(credential),
        'Content-Type': 'application/json'
      },
      method: 'GET'
    });

    if (!response.ok) {
      return [];
    }

    const data = await response.json() as TableAPIResponse;
    const scopes: string[] = [];

    if (data.result && Array.isArray(data.result)) {
      for (const record of data.result) {
        if (record.scope) {
          scopes.push(record.scope);
        }
      }
    }

    return scopes;
  } catch {
    // Completion must keep stdout reserved for candidates.
    if (process.env.SN_CRED_STORE_DEBUG) {
      process.stderr.write('[nex] scope completion failed. Run nex auth doctor to check credential storage.\n');
    }

    return [];
  }
}

/**
 * Cache for storing scope query results
 */
const scopeCache = new Map<string, { scopes: string[], timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

/**
 * Get cached scopes or query if needed
 * This provides a simple caching mechanism to speed up autocomplete
 * @param authAlias - Authentication alias to use
 * @param prefix - Prefix to filter scopes by
 * @returns Promise resolving to array of scope names
 */
export async function getCachedScopes(authAlias: string | undefined, prefix: string = ''): Promise<string[]> {
  const cacheKey = `${authAlias || 'default'}:${prefix}`;
  const cached = scopeCache.get(cacheKey);
  
  if (cached && (Date.now() - cached.timestamp) < CACHE_TTL) {
    return cached.scopes;
  }

  const scopes = await queryScopes(authAlias, prefix);
  scopeCache.set(cacheKey, { scopes, timestamp: Date.now() });
  
  return scopes;
}

