import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useSWRConfig } from 'swr';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AuthAPI } from '@/api/routes/AuthAPI';
import { InvitationsAPI } from '@/api/routes/InvitationsAPI';
import { useAuth } from '@/context/AuthContext';
import { extractErrorMessage } from '@/utils/error';
import { buildLoginPath, sanitizeRedirectPath } from '@/utils/redirect';
import { Loader2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

const POLL_INTERVAL_MS = 5000;
const AUTH_CHANNEL_NAME = 'taskflow_auth_sync';

const VerifyEmailPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { mutate: globalMutate } = useSWRConfig();
  const { user, isAuthenticated, isLoading, refreshUser, logout } = useAuth();

  const inviteToken = searchParams.get('inviteToken') ?? '';
  const redirect = sanitizeRedirectPath(searchParams.get('redirect'));
  const loginTarget = buildLoginPath({ redirect, inviteToken });
  const completingRef = useRef(false);

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const completeVerification = useCallback(async () => {
    if (completingRef.current) return;
    completingRef.current = true;
    await refreshUser();

    if (inviteToken) {
      try {
        const accepted = await InvitationsAPI.acceptByToken(inviteToken);
        await Promise.all([
          globalMutate('/invitations/mine'),
          globalMutate('/organizations'),
        ]);
        toast.success(`Email verified! Joined "${accepted.project.name}" in ${accepted.organization.name}.`);
        navigate(`/orgs/${accepted.organization.id}/projects/${accepted.project.id}`, {
          replace: true,
        });
        return;
      } catch {
        toast.info('Email verified! Please review your invitation.');
        navigate(`/invites/accept?token=${encodeURIComponent(inviteToken)}`, {
          replace: true,
        });
        return;
      }
    }

    toast.success('Email verified! Welcome to TaskSetter.');
    navigate(redirect || '/organizations', { replace: true });
  }, [globalMutate, inviteToken, navigate, redirect, refreshUser]);

  const checkStatus = useCallback(
    async (showPendingToast = false) => {
      if (!isAuthenticated || completingRef.current) return;
      setChecking(true);
      try {
        const status = await AuthAPI.getVerificationStatus();
        setCooldownSeconds(status.retry_after_seconds);

        if (status.email_verified) {
          await completeVerification();
          return;
        }

        if (showPendingToast) {
          toast.info('Not verified yet. Please click the link in your email.');
        }
      } catch {
        // Silent retry on background poll
      } finally {
        setChecking(false);
      }
    },
    [completeVerification, isAuthenticated],
  );

  // Initial status fetch + visibility-aware 5s polling
  useEffect(() => {
    if (isLoading || !isAuthenticated || user?.email_verified) return;

    void checkStatus(false);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkStatus(false);
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkStatus(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isLoading, isAuthenticated, user?.email_verified, checkStatus]);

  // Instant wake-up when verified in another tab of the same browser
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'email_verified') {
        void checkStatus(false);
      }
    };
    return () => channel.close();
  }, [checkStatus]);

  // 1-second local countdown tick for resend button
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  const handleResend = async () => {
    setResending(true);
    try {
      const res = await AuthAPI.resendVerification();
      setCooldownSeconds(res.retry_after_seconds);
      if (res.already_verified) {
        await completeVerification();
      } else {
        toast.success('A new verification link has been sent to your email.');
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to resend verification email'));
    } finally {
      setResending(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate(loginTarget, { replace: true });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/40">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={loginTarget} replace />;
  }

  if (user?.email_verified) {
    const verifiedTarget = inviteToken
      ? `/invites/accept?token=${encodeURIComponent(inviteToken)}`
      : redirect || '/organizations';
    return <Navigate to={verifiedTarget} replace />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-2 pb-4">
          <div className="flex justify-center mb-1">
            <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
              <MailCheck className="h-6 w-6 text-primary" />
            </div>
          </div>
          <CardTitle className="text-2xl">Verify your email</CardTitle>
          <CardDescription>
            We sent a verification link to{' '}
            <span className="font-medium text-foreground">{user?.email}</span>
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground space-y-2">
            <p>
              Open the email and click the <strong>Verify Email</strong> link to activate your
              account. This page checks your status automatically every 5 seconds.
            </p>
            <p className="text-xs">
              Don&apos;t see the email? Please check your <strong>spam or junk folder</strong> as
              well.
            </p>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground py-1">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Waiting for verification…</span>
          </div>

          <div className="space-y-2">
            <Button
              type="button"
              className="w-full"
              disabled={checking}
              onClick={() => void checkStatus(true)}
            >
              {checking ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-1.5" />
              )}
              I&apos;ve verified my email
            </Button>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={resending || cooldownSeconds > 0}
              onClick={() => void handleResend()}
            >
              {resending
                ? 'Sending…'
                : cooldownSeconds > 0
                  ? `Resend email in ${cooldownSeconds}s`
                  : 'Resend verification email'}
            </Button>

            <Button
              type="button"
              variant="ghost"
              className="w-full text-muted-foreground"
              onClick={() => void handleSignOut()}
            >
              <LogOut className="h-4 w-4 mr-1.5" />
              Sign out / Use a different email
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default VerifyEmailPage;

