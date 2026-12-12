import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import { apiFetch } from '../utils/apiConfig';

export default function ProtectedRoute() {
  const [status, setStatus] = useState('checking'); // 'checking' | 'authed' | 'unauthed'

  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const res = await apiFetch('/api/auth/me', { method: 'GET' });
        if (!active) return;

        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (data?.user) {
            localStorage.setItem('adminSession', JSON.stringify(data.user));
          }
          setStatus('authed');
        } else {
          localStorage.removeItem('adminSession');
          setStatus('unauthed');
        }
      } catch {
        if (!active) return;
        setStatus('unauthed');
      }
    }

    verifySession();
    return () => {
      active = false;
    };
  }, []);

  if (status === 'checking') {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CircularProgress size={36} />
      </Box>
    );
  }

  if (status === 'unauthed') {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
