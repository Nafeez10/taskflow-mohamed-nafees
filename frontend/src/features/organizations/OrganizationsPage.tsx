import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import Navbar from '@/components/layout/Navbar';
import OrganizationCard from '@/components/organizations/OrganizationCard';
import CreateOrganizationDialog from '@/components/organizations/CreateOrganizationDialog';
import { useOrganizations } from '@/api/routes/OrganizationsAPI';
import { InvitationsAPI, useMyInvitations } from '@/api/routes/InvitationsAPI';
import { extractErrorMessage } from '@/utils/error';
import { formatDate } from '@/utils/date';
import { Building2, Check, Loader2, Mail, Plus, X } from 'lucide-react';
import { toast } from 'sonner';

const OrganizationsSkeleton = () => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {Array.from({ length: 3 }).map((_, i) => (
      <div key={i} className="border rounded-lg p-6 space-y-3">
        <div className="h-4 bg-muted animate-pulse rounded w-3/4" />
        <div className="h-3 bg-muted animate-pulse rounded w-full" />
        <div className="h-3 bg-muted animate-pulse rounded w-2/3" />
      </div>
    ))}
  </div>
);

const OrganizationsPage = () => {
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);
  const [processingInviteId, setProcessingInviteId] = useState<string | null>(null);

  const { organizations, isLoading, error, mutate } = useOrganizations();
  const {
    invitations,
    isLoading: invitesLoading,
    mutate: mutateInvitations,
  } = useMyInvitations();

  const handleAcceptInvite = async (invitationId: string) => {
    setProcessingInviteId(invitationId);
    try {
      const result = await InvitationsAPI.acceptById(invitationId);
      await Promise.all([mutate(), mutateInvitations()]);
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
      await mutateInvitations();
      toast.success('Invitation declined');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to decline invitation'));
    } finally {
      setProcessingInviteId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="container mx-auto px-4 py-8 space-y-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Organizations</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Select an organization workspace or create a new one
            </p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4 mr-1" />
            New Organization
          </Button>
        </div>

        {/* Pending Invitations Banner */}
        {!invitesLoading && invitations.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Pending Project Invitations
              </h2>
              <Badge variant="secondary" className="text-xs">
                {invitations.length}
              </Badge>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {invitations.map((inv) => (
                <Card key={inv.id}>
                  <CardContent className="p-4 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold truncate">{inv.project.name}</p>
                        <Badge variant="outline" className="text-[11px]">
                          {inv.organization.name}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Invited by {inv.inviter_name} as{' '}
                        <span className="font-medium lowercase">{inv.initial_preset}</span> · Expires{' '}
                        {formatDate(inv.expires_at)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        disabled={processingInviteId === inv.id}
                        onClick={() => void handleAcceptInvite(inv.id)}
                      >
                        {processingInviteId === inv.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5 mr-1" />
                            Accept
                          </>
                        )}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={processingInviteId === inv.id}
                        onClick={() => void handleDeclineInvite(inv.id)}
                        aria-label="Decline invitation"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}

        {isLoading && <OrganizationsSkeleton />}

        {error && !isLoading && (
          <div className="text-center py-12 text-destructive text-sm">
            Failed to load organizations. Please refresh and try again.
          </div>
        )}

        {!isLoading && !error && organizations.length === 0 && (
          <div className="text-center py-20 text-muted-foreground border rounded-xl bg-muted/20">
            <Building2 className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="text-lg font-medium text-foreground">No organizations yet</p>
            <p className="text-sm mt-1 max-w-md mx-auto">
              Create your first organization to start creating projects and inviting contributors, or
              accept an invitation link sent to your email.
            </p>
            <Button className="mt-5" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4 mr-1" />
              Create Organization
            </Button>
          </div>
        )}

        {!isLoading && !error && organizations.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {organizations.map((org) => (
              <OrganizationCard key={org.id} organization={org} />
            ))}
          </div>
        )}
      </main>

      <CreateOrganizationDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        mutate={mutate}
        onCreated={(orgId) => navigate(`/orgs/${orgId}/projects`)}
      />
    </div>
  );
};

export default OrganizationsPage;

