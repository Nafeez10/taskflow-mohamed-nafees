import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AuthAPI } from '@/api/routes/AuthAPI';
import { useAuth } from '@/context/AuthContext';
import { extractErrorMessage } from '@/utils/error';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';

const AUTH_CHANNEL_NAME = 'taskflow_auth_sync';

const ConfirmEmailVerificationPage = () => {
  const [searchParams] = useSearchParams();
  const { isAuthenticated, refreshUser } = useAuth();
  const token = searchParams.get('token') ?? '';

  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>(() =>
    token ? 'verifying' : 'error',
  );
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [errorMessage, setErrorMessage] = useState(() =>
    token ? '' : 'Missing verification token.',
  );

  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;

    const run = async () => {
      try {
        const res = await AuthAPI.verifyEmail(token);
        if (cancelled) return;
        setVerifiedEmail(res.email);
        setStatus('success');

        if (typeof BroadcastChannel !== 'undefined') {
          const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
          channel.postMessage({ type: 'email_verified' });
          channel.close();
        }

        await refreshUser();
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setErrorMessage(
          extractErrorMessage(err, 'Verification link is invalid, superseded, or expired.'),
        );
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [token, refreshUser]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-1">
          <CardTitle className="text-xl">Email Verification</CardTitle>
          <CardDescription>TaskSetter Account Activation</CardDescription>
        </CardHeader>

        <CardContent className="text-center space-y-5">
          {status === 'verifying' && (
            <div className="flex flex-col items-center gap-3 py-6">
              <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Verifying your email address…</p>
            </div>
          )}

          {status === 'success' && (
            <div className="space-y-4 py-2">
              <CheckCircle2 className="h-10 w-10 text-green-600 mx-auto" />
              <div className="space-y-1">
                <p className="font-medium">Email verified!</p>
                <p className="text-sm text-muted-foreground">
                  <strong>{verifiedEmail}</strong> is now verified and active.
                </p>
              </div>
              <Button
                className="w-full"
                render={<Link to={isAuthenticated ? '/organizations' : '/login'} />}
              >
                {isAuthenticated ? 'Continue to Organizations' : 'Sign In to TaskSetter'}
              </Button>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-4 py-2">
              <AlertCircle className="h-10 w-10 text-destructive mx-auto" />
              <p className="text-sm text-destructive">{errorMessage}</p>
              <Button
                variant="outline"
                className="w-full"
                render={<Link to={isAuthenticated ? '/verify-email' : '/login'} />}
              >
                {isAuthenticated ? 'Back to Verification Page' : 'Go to Sign In'}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default ConfirmEmailVerificationPage;
