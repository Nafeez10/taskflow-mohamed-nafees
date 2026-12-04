import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSWRConfig } from 'swr';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { InvitationsAPI } from '@/api/routes/InvitationsAPI';
import { useAuth } from '@/context/AuthContext';
import type { VerifyInvitationResponse } from '@/types';
import { extractErrorMessage } from '@/utils/error';
import { formatDate } from '@/utils/date';
import { ColdStartToast } from '@/components/ui/cold-start-toast';
import { useDelayedFlag } from '@/hooks/useDelayedFlag';
import { Building2, CheckCircle2, FolderKanban, Loader2, LogOut, Mail, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

const AcceptInvitePage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { mutate: globalMutate } = useSWRConfig();
  const { user, isAuthenticated, isLoading: authLoading, logout } = useAuth();

  const token = searchParams.get('token') ?? '';
  const [invite, setInvite] = useState<VerifyInvitationResponse | null>(null);
  const [verifying, setVerifying] = useState(true);
  const [verifyError, setVerifyError] = useState('');
  const [accepting, setAccepting] = useState(false);

  const showColdStart = useDelayedFlag(verifying || authLoading || accepting);

  useEffect(() => {
    if (!token) {
      setVerifyError('Missing invitation token');
      setVerifying(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      setVerifying(true);
      setVerifyError('');
      try {
        const res = await InvitationsAPI.verify(token);
        if (!cancelled) setInvite(res);
      } catch (err) {
        if (!cancelled) {
          setVerifyError(extractErrorMessage(err, 'Invalid or expired invitation link'));
        }
      } finally {
        if (!cancelled) setVerifying(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleAccept = async () => {
    if (!token) return;
    setAccepting(true);
    try {
      const result = await InvitationsAPI.acceptByToken(token);
      await Promise.all([
        globalMutate('/invitations/mine'),
        globalMutate('/organizations'),
      ]);
      toast.success(`Joined "${result.project.name}" in ${result.organization.name}`);
      navigate(`/orgs/${result.organization.id}/projects/${result.project.id}`, {
        replace: true,
      });
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to accept invitation'));
    } finally {
      setAccepting(false);
    }
  };

  const handleSwitchAccount = async () => {
    await logout();
  };

  const emailMismatch =
    isAuthenticated &&
    invite &&
    user?.email.toLowerCase() !== invite.invitee_email.toLowerCase();

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-1">
          <div className="flex justify-center mb-2">
            <Mail className="h-8 w-8 text-primary" />
          </div>
          <CardTitle className="text-xl">Project Contribution Invite</CardTitle>
          <CardDescription>TaskSetter Workspace Invitation</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {verifying || authLoading ? (
            <div className="flex flex-col items-center gap-3 py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Verifying invitation…</p>
            </div>
          ) : verifyError || !invite ? (
            <div className="text-center space-y-4 py-4">
              <AlertCircle className="h-10 w-10 text-destructive mx-auto" />
              <p className="text-sm text-destructive">{verifyError}</p>
              <Button variant="outline" render={<Link to="/organizations" />}>
                Go to Dashboard
              </Button>
            </div>
          ) : (
            <>
              <div className="rounded-lg border bg-muted/30 p-4 space-y-3 text-sm">
                <p className="text-muted-foreground">
                  <strong className="text-foreground">{invite.inviter_name}</strong> invited{' '}
                  <strong className="text-foreground">{invite.invitee_email}</strong> to contribute
                  to:
                </p>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">{invite.organization_name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <FolderKanban className="h-4 w-4 text-muted-foreground" />
                    <span className="font-semibold">{invite.project_name}</span>
                    <Badge variant="secondary" className="text-[11px] lowercase">
                      {invite.initial_preset}
                    </Badge>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground">
                  Expires {formatDate(invite.expires_at)}
                </p>
              </div>

              {!isAuthenticated ? (
                <div className="space-y-3">
                  {!invite.account_exists ? (
                    <>
                      <p className="text-xs text-muted-foreground text-center">
                        No TaskSetter account exists for <strong>{invite.invitee_email}</strong> yet.
                        Create your account to enter this organization and project.
                      </p>
                      <Button
                        className="w-full"
                        render={
                          <Link
                            to={`/register?inviteToken=${encodeURIComponent(token)}&email=${encodeURIComponent(invite.invitee_email)}`}
                          />
                        }
                      >
                        Create Account &amp; Accept Invite
                      </Button>
                      <p className="text-center text-xs text-muted-foreground">
                        Already registered?{' '}
                        <Link
                          to={`/login?redirect=${encodeURIComponent(`/invites/accept?token=${token}`)}`}
                          className="underline text-foreground"
                        >
                          Sign in
                        </Link>
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-muted-foreground text-center">
                        Sign in as <strong>{invite.invitee_email}</strong> to accept this
                        invitation.
                      </p>
                      <Button
                        className="w-full"
                        render={
                          <Link
                            to={`/login?redirect=${encodeURIComponent(`/invites/accept?token=${token}`)}`}
                          />
                        }
                      >
                        Sign In to Accept
                      </Button>
                    </>
                  )}
                </div>
              ) : emailMismatch ? (
                <div className="space-y-3 text-center">
                  <p className="text-xs text-destructive">
                    You are currently signed in as <strong>{user?.email}</strong>, but this invite
                    is for <strong>{invite.invitee_email}</strong>.
                  </p>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => void handleSwitchAccount()}
                  >
                    <LogOut className="h-4 w-4 mr-1.5" />
                    Sign out to switch account
                  </Button>
                </div>
              ) : (
                <Button
                  className="w-full"
                  disabled={accepting}
                  onClick={() => void handleAccept()}
                >
                  {accepting ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 mr-1.5" />
                  )}
                  Accept &amp; Enter Project
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
      <ColdStartToast visible={showColdStart} />
    </div>
  );
};

export default AcceptInvitePage;

