const API_BASE = '/api';

interface LoginPayload {
  email: string;
  password: string;
  remember_me?: boolean;
}

interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  phone?: string;
}

interface ApiResponse {
  status: 'success' | 'error';
  message?: string;
  data?: any;
}

async function parseJsonResponse(res: Response): Promise<ApiResponse> {
  const text = await res.text();
  if (!text) {
    return {
      status: 'error',
      message: `Server returned an empty response (HTTP ${res.status}).`,
    };
  }
  try {
    return JSON.parse(text);
  } catch {
    return {
      status: 'error',
      message: res.ok
        ? 'Invalid response from server.'
        : `Authentication server error (HTTP ${res.status}). Please try again.`,
    };
  }
}

export async function login(payload: LoginPayload): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await parseJsonResponse(res);
}

export async function register(payload: RegisterPayload): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await parseJsonResponse(res);
}

export async function logout(accessToken: string): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/auth/logout`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`
    },
  });
  return await res.json();
}

export async function refreshToken(refreshToken: string): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  return await res.json();
}

export async function forgotPassword(email: string): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return await res.json();
}

export async function resetPassword(password: string, accessToken: string): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/auth/reset-password`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`
    },
    body: JSON.stringify({ password }),
  });
  return await res.json();
}

export async function getCurrentUser(accessToken: string): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/auth/me`, {
    headers: { 'Authorization': `Bearer ${accessToken}` },
  });
  return await res.json();
}

export async function sendChatMessage(
  message: string,
  history: { role: string; text: string }[],
  accessToken: string,
  _contextData?: { transactions?: any[]; budgets?: any[]; goals?: any[]; user?: any }
): Promise<{ reply: string; error?: string; quotaExceeded?: boolean; sessionExpired?: boolean }> {
  const callChat = async (tokenToUse: string) => {
    const res = await fetch(`${API_BASE}/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${tokenToUse}`
      },
      body: JSON.stringify({ message, history }),
    });
    const data = await parseJsonResponse(res);
    return { res, data };
  };

  try {
    const activeToken = localStorage.getItem('ff_token') || accessToken;
    let { res, data } = await callChat(activeToken);

    // Automatically refresh expired access token once using ff_refresh_token
    if (res.status === 401) {
      const storedRefresh = localStorage.getItem('ff_refresh_token');
      if (storedRefresh) {
        try {
          const refreshed = await refreshToken(storedRefresh);
          if (refreshed.status === 'success' && refreshed.data?.access_token) {
            localStorage.setItem('ff_token', refreshed.data.access_token);
            if (refreshed.data.refresh_token) {
              localStorage.setItem('ff_refresh_token', refreshed.data.refresh_token);
            }
            ({ res, data } = await callChat(refreshed.data.access_token));
          }
        } catch {
          // Refresh failed; fall through to sessionExpired error
        }
      }
    }

    if (res.status === 401) {
      const errMsg = 'Your login session has expired. Please log out and sign in again to use FinFlow AI.';
      return {
        reply: errMsg,
        error: errMsg,
        sessionExpired: true,
      };
    }

    if (!res.ok || data.status === 'error') {
      const errMsg = data.message || `Request failed (HTTP ${res.status}).`;
      return {
        reply: errMsg,
        error: errMsg,
        quotaExceeded: Boolean((data as any).quotaExceeded) || res.status === 429,
      };
    }
    return {
      reply: (data as any).reply || data.message || "I've reviewed your request. What financial question can I help you with?"
    };
  } catch {
    const errMsg = "I'm currently having trouble connecting. Please check your server connection and try again.";
    return {
      reply: errMsg,
      error: errMsg,
    };
  }
}

export async function fetchAIInsights(data: {
  income: number;
  transactions: any[];
  budgets: any[];
}): Promise<any[]> {
  try {
    const res = await fetch(`${API_BASE}/ai/insights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
}

export async function parseWithNLP(
  text: string,
  targetType: 'transaction' | 'reminder' | 'goal' | 'budget',
  accessToken?: string | null
): Promise<{ status: 'success'; data: any; source: 'ai' | 'deterministic' }> {
  // If accessToken is provided, attempt backend API
  if (accessToken) {
    try {
      const res = await fetch(`${API_BASE}/ai/nlp-parse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({ text, targetType }),
      });
      const json = await res.json();
      if (json.status === 'success' && json.data) {
        return { status: 'success', data: json.data, source: 'ai' };
      }
    } catch {
      // Fallback seamlessly to local deterministic parser
    }
  }

  // Deterministic local parser
  if (targetType === 'transaction') {
    const { parseTransactionNLP } = await import('../utils/nlpParser');
    return { status: 'success', data: parseTransactionNLP(text), source: 'deterministic' };
  } else if (targetType === 'reminder') {
    const { parseReminderNLP } = await import('../utils/nlpParser');
    return { status: 'success', data: parseReminderNLP(text), source: 'deterministic' };
  } else if (targetType === 'goal') {
    const { parseGoalNLP } = await import('../utils/nlpParser');
    return { status: 'success', data: parseGoalNLP(text), source: 'deterministic' };
  } else {
    const { parseBudgetNLP } = await import('../utils/nlpParser');
    return { status: 'success', data: parseBudgetNLP(text), source: 'deterministic' };
  }
}

