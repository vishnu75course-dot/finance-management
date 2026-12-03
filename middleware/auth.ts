import { Request, Response, NextFunction } from "express";
import { getAuthClient } from "../config/supabaseClient.js";
import {
  verifyLocalToken,
  readLocalStore,
  formatLocalUserResponse,
  isSupabaseNetworkError,
} from "../utils/localAuthStore.js";

export interface AuthenticatedRequest extends Request {
  user?: any;
}

function resolveLocalUser(token: string) {
  const decoded = verifyLocalToken(token);
  if (!decoded) return null;

  const store = readLocalStore();
  const localUser = store.users.find((u) => u.id === decoded.id);
  if (!localUser) return null;

  return {
    ...formatLocalUserResponse(localUser),
    isLocal: true,
  };
}

export async function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ 
        status: 'error', 
        message: 'Authorization header required' 
      });
    }

    const token = authHeader.replace('Bearer ', '');

    // Check local JWT first if signed locally
    const localUser = resolveLocalUser(token);
    if (localUser) {
      req.user = localUser;
      return next();
    }

    try {
      const { data: { user }, error } = await getAuthClient().auth.getUser(token);

      if (error) {
        if (isSupabaseNetworkError(error)) {
          return res.status(401).json({
            status: 'error',
            message: 'Session cannot be verified offline. Please log in again.'
          });
        }
        return res.status(401).json({ 
          status: 'error', 
          message: 'Invalid or expired token' 
        });
      }

      if (!user) {
        return res.status(401).json({ 
          status: 'error', 
          message: 'Invalid or expired token' 
        });
      }

      req.user = user;
      next();
    } catch (sbErr: any) {
      if (isSupabaseNetworkError(sbErr)) {
        return res.status(401).json({
          status: 'error',
          message: 'Session cannot be verified offline. Please log in again.'
        });
      }
      throw sbErr;
    }
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({ status: 'error', message: 'Authentication failed' });
  }
}

export async function optionalAuthMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.replace('Bearer ', '');
      const localUser = resolveLocalUser(token);
      if (localUser) {
        req.user = localUser;
        return next();
      }
      const { data: { user } } = await getAuthClient().auth.getUser(token);
      if (user) req.user = user;
    }
    next();
  } catch {
    next();
  }
}
