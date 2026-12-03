import { Router, Request, Response } from "express";
import supabase, { getAuthClient } from "../config/supabaseClient.js";
import {
  isSupabaseNetworkError,
  readLocalStore,
  writeLocalStore,
  signLocalToken,
  verifyLocalToken,
  formatLocalUserResponse,
  hashPassword,
  comparePassword,
} from "../utils/localAuthStore.js";

const router = Router();

router.post("/register", async (req: Request, res: Response) => {
  try {
    const { name, email, password, phone } = req.body;

    if (!email || !password) {
      return res.json({ 
        status: 'error', 
        message: 'Email and password are required' 
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const displayName = String(name || normalizedEmail.split('@')[0]).trim();

    let supabaseNetworkFailed = false;
    try {
      const { data, error } = await supabase.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { name: displayName, phone: phone || '' }
      });

      if (error) {
        if (isSupabaseNetworkError(error)) {
          supabaseNetworkFailed = true;
        } else {
          return res.json({ status: 'error', message: error.message });
        }
      } else if (data?.user) {
        const authUser = data.user;
        const { error: profileError } = await supabase
          .from('users')
          .insert([{
            id: authUser.id,
            name: displayName,
            email: normalizedEmail,
            password: 'managed_by_supabase_auth',
            monthly_income: 0,
            currency: 'INR'
          }]);

        if (profileError) {
          console.error('Profile creation error:', profileError);
        }

        return res.status(201).json({ 
          status: 'success', 
          message: 'Account created successfully',
          data: { user: authUser }
        });
      }
    } catch (sbErr: any) {
      if (isSupabaseNetworkError(sbErr)) {
        supabaseNetworkFailed = true;
      } else {
        throw sbErr;
      }
    }

    if (supabaseNetworkFailed) {
      const store = readLocalStore();
      const existing = store.users.find((u) => u.email.toLowerCase() === normalizedEmail);
      if (existing) {
        return res.json({
          status: 'error',
          message: 'An account with this email already exists.'
        });
      }

      const hashedPassword = await hashPassword(password);
      const newUser = {
        id: String(Date.now()),
        name: displayName,
        email: normalizedEmail,
        phone: phone ? String(phone).trim() : '',
        password: hashedPassword,
        monthlyIncome: 50000,
        currency: '₹',
      };
      store.users.push(newUser);
      writeLocalStore(store);

      return res.status(201).json({
        status: 'success',
        message: 'Account created successfully',
        data: { user: formatLocalUserResponse(newUser) }
      });
    }
  } catch (error: any) {
    console.error('Registration error:', error);
    res.json({ status: 'error', message: error.message || 'Registration failed' });
  }
});

router.post("/login", async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.json({ 
        status: 'error', 
        message: 'Email and password are required' 
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    let supabaseNetworkFailed = false;

    try {
      const { data, error } = await getAuthClient().auth.signInWithPassword({
        email: normalizedEmail,
        password
      });

      if (error) {
        if (isSupabaseNetworkError(error)) {
          supabaseNetworkFailed = true;
        } else {
          return res.json({ status: 'error', message: error.message });
        }
      } else if (data?.user) {
        return res.json({ 
          status: 'success', 
          data: { 
            user: data.user, 
            access_token: data.session?.access_token,
            refresh_token: data.session?.refresh_token
          }
        });
      }
    } catch (sbErr: any) {
      if (isSupabaseNetworkError(sbErr)) {
        supabaseNetworkFailed = true;
      } else {
        throw sbErr;
      }
    }

    if (supabaseNetworkFailed) {
      const store = readLocalStore();
      const user = store.users.find((u) => u.email.toLowerCase() === normalizedEmail);
      if (!user) {
        return res.json({ status: 'error', message: 'Invalid email or password' });
      }

      const validPassword = await comparePassword(password, user.password);
      if (!validPassword) {
        return res.json({ status: 'error', message: 'Invalid email or password' });
      }

      const token = signLocalToken(user);
      return res.json({
        status: 'success',
        data: {
          user: formatLocalUserResponse(user),
          access_token: token,
          refresh_token: token,
        }
      });
    }
  } catch (error: any) {
    console.error('Login error:', error);
    res.json({ status: 'error', message: error.message || 'Login failed' });
  }
});

router.post("/logout", async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const token = authHeader.replace('Bearer ', '');
      // Local JWT tokens don't need server-side invalidation
      const localDecoded = verifyLocalToken(token);
      if (!localDecoded) {
        // Only call Supabase signOut for real Supabase tokens
        try {
          await supabase.auth.admin.signOut(token);
        } catch (sbErr: any) {
          if (!isSupabaseNetworkError(sbErr)) {
            console.error('Supabase logout error:', sbErr);
          }
        }
      }
    }
    res.json({ status: 'success', message: 'Logged out successfully' });
  } catch (error: any) {
    console.error('Logout error:', error);
    // Always succeed logout from client perspective
    res.json({ status: 'success', message: 'Logged out successfully' });
  }
});

router.post("/refresh", async (req: Request, res: Response) => {
  try {
    const { refresh_token } = req.body;
    if (!refresh_token) {
      return res.status(400).json({ status: 'error', message: 'Refresh token required' });
    }

    // Local JWT tokens are self-contained — just re-issue them
    const localDecoded = verifyLocalToken(refresh_token);
    if (localDecoded?.isLocal) {
      const store = readLocalStore();
      const user = store.users.find((u) => u.id === localDecoded.id);
      if (!user) {
        return res.status(401).json({ status: 'error', message: 'User not found' });
      }
      const newToken = signLocalToken(user);
      return res.json({
        status: 'success',
        data: { access_token: newToken, refresh_token: newToken }
      });
    }

    try {
      const { data, error } = await getAuthClient().auth.refreshSession({ refresh_token });
      if (error) {
        if (isSupabaseNetworkError(error)) {
          return res.status(503).json({ status: 'error', message: 'Server unavailable. Please log in again.' });
        }
        return res.status(401).json({ status: 'error', message: error.message });
      }
      res.json({ 
        status: 'success', 
        data: { 
          access_token: data.session?.access_token,
          refresh_token: data.session?.refresh_token
        }
      });
    } catch (sbErr: any) {
      if (isSupabaseNetworkError(sbErr)) {
        return res.status(503).json({ status: 'error', message: 'Server unavailable. Please log in again.' });
      }
      throw sbErr;
    }
  } catch (error: any) {
    console.error('Token refresh error:', error);
    res.status(500).json({ status: 'error', message: error.message || 'Token refresh failed' });
  }
});

router.post("/forgot-password", async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ status: 'error', message: 'Email is required' });
    }

    const { error } = await getAuthClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password`
    });

    if (error) {
      return res.status(400).json({ status: 'error', message: error.message });
    }

    res.json({ status: 'success', message: 'Password reset email sent' });
  } catch (error: any) {
    console.error('Forgot password error:', error);
    res.status(500).json({ status: 'error', message: error.message || 'Failed to send reset email' });
  }
});

router.post("/reset-password", async (req: Request, res: Response) => {
  try {
    const { password } = req.body;
    const authHeader = req.headers.authorization;
    
    if (!password) {
      return res.status(400).json({ status: 'error', message: 'Password is required' });
    }
    if (!authHeader) {
      return res.status(401).json({ status: 'error', message: 'Authorization required' });
    }

    const token = authHeader.replace('Bearer ', '');
    const { error } = await supabase.auth.admin.updateUserById(
      (await getAuthClient().auth.getUser(token)).data.user?.id || '',
      { password }
    );

    if (error) {
      return res.status(400).json({ status: 'error', message: error.message });
    }

    res.json({ status: 'success', message: 'Password updated successfully' });
  } catch (error: any) {
    console.error('Reset password error:', error);
    res.status(500).json({ status: 'error', message: error.message || 'Password reset failed' });
  }
});

router.get("/me", async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ status: 'error', message: 'Authorization required' });
    }

    const token = authHeader.replace('Bearer ', '');

    const localDecoded = verifyLocalToken(token);
    if (localDecoded?.isLocal) {
      const store = readLocalStore();
      const localUser = store.users.find((u) => u.id === localDecoded.id);
      if (!localUser) {
        return res.status(401).json({ status: 'error', message: 'Invalid token' });
      }
      return res.json({ status: 'success', data: { user: formatLocalUserResponse(localUser) } });
    }

    const { data: { user }, error } = await getAuthClient().auth.getUser(token);

    if (error || !user) {
      return res.status(401).json({ status: 'error', message: 'Invalid token' });
    }

    res.json({ status: 'success', data: { user } });
  } catch (error: any) {
    console.error('Get user error:', error);
    res.status(500).json({ status: 'error', message: error.message || 'Failed to get user' });
  }
});

export default router;