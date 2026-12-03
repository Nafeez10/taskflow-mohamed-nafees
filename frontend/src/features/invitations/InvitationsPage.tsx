import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSWRConfig } from 'swr';
import { useAuth } from '@/context/AuthContext';
import { InvitationsAPI, useMyInvitations } from '@/api/routes/InvitationsAPI';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { extractErrorMessage } from '@/utils/error';
import { formatDate } from '@/utils/date';
import { Building2, Check, FolderKanban, Loader2, Mail, MailOpen, X } from 'lucide-react';
import { toast } from 'sonner';

const InvitationsSkeleton = () => (
  <div className="grid gap-4 md:grid-cols-2">
    {Array.from({ length: 2 }).map((_, i) => (
      <div key={i} className="border rounded-xl p-5 space-y-3">
        <div className="h-4 bg-muted animate-pulse rounded w-2/3" />
        <div className="h-3 bg-muted animate-pulse rounded w-1/2" />
        <div className="flex gap-2 pt-2">
          <div className="h-8 bg-muted animate-pulse rounded w-20" />
          <div className="h-8 bg-muted animate-pulse rounded w-20" />
        </div>
      </div>
    ))}
  </div>
);

const InvitationsPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { mutate: globalMutate } = useSWRConfig();
  const { invitations, isLoading, error, mutate } = useMyInvitations();
  const [processingInviteId, setProcessingInviteId] = useState<string | null>(null);

  const handleAcceptInvite = async (invitationId: string) => {
    setProcessingInviteId(invitationId);
    try {
      const result = await InvitationsAPI.acceptById(invitationId);
      await Promise.all([mutate(), globalMutate('/organizations')]);
      toast.success(`Joined "${result.project.name}" in ${result.organization.name}`);
      navigate(`/orgs/${result.organization.id}/projects/${result.project.id}`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to accept invitation'));
    } finally {
      setProcessingInviteId(null);
    }
  };

  const handleDeclineInvite = async (invitationId: string) => {
    setProcessingInviteId(invitationId);
    try {
      await InvitationsAPI.declineById(invitationId);
      await mutate();
      toast.success('Invitation declined');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to decline invitation'));
    } finally {
      setProcessingInviteId(null);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold">Project Invitations</h1>
            {!isLoading && invitations.length > 0 && (
              <Badge variant="secondary" className="text-xs">
                {invitations.length} pending
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Pending workspace and project invitations sent to{' '}
            <span className="font-medium text-foreground">{user?.email}</span>
          </p>
        </div>
      </div>

      {isLoading && <InvitationsSkeleton />}

      {error && !isLoading && (
        <div className="text-center py-12 border rounded-xl bg-muted/20 space-y-3">
          <p className="text-sm text-destructive">Failed to load invitations.</p>
          <Button variant="outline" size="sm" onClick={() => void mutate()}>
            Try again
          </Button>
        </div>
      )}

      {!isLoading && !error && invitations.length === 0 && (
        <div className="text-center py-20 text-muted-foreground border rounded-xl bg-muted/20 px-4">
          <MailOpen className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p className="text-lg font-medium text-foreground">No pending invitations</p>
          <p className="text-sm mt-1 max-w-md mx-auto">
            When someone invites <strong>{user?.email}</strong> to collaborate on a project, it
            will appear here as well as in your inbox.
          </p>
          <Button variant="outline" className="mt-5" render={<Link to="/organizations" />}>
            <Building2 className="h-4 w-4 mr-1.5" />
            Go to Organizations
          </Button>
        </div>
      )}

      {!isLoading && !error && invitations.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {invitations.map((inv) => {
            const isBusy = processingInviteId === inv.id;
            return (
              <Card key={inv.id}>
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <FolderKanban className="h-4 w-4 text-primary shrink-0" />
                        <p className="text-base font-semibold truncate">{inv.project.name}</p>
                        <Badge variant="secondary" className="text-[11px] lowercase">
                          {inv.initial_preset}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Building2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{inv.organization.name}</span>
                      </div>
                    </div>

                    <Mail className="h-4 w-4 text-muted-foreground shrink-0 mt-1" />
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Invited by <strong className="text-foreground">{inv.inviter_name}</strong> ·
                    Expires {formatDate(inv.expires_at)}
                  </p>

                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleAcceptInvite(inv.id)}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                      ) : (
                        <Check className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      Accept &amp; Join
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => void handleDeclineInvite(inv.id)}
                    >
                      <X className="h-3.5 w-3.5 mr-1.5" />
                      Decline
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default InvitationsPage;

